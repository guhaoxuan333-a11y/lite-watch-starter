#!/usr/bin/env python3
"""Align only the v2.2-compatible JSON metadata in a native unsigned APP.

The payload bytes of every non-target ZIP entry are copied unchanged. The
outer APP remains exactly the standard three-entry container.
"""
from __future__ import annotations

import argparse
import io
import json
import os
import tempfile
import zipfile
from pathlib import Path

APP_ENTRIES = {"entry-default.hap", "pack.info", "pac.json"}
HAP_CONFIG = "config.json"
HAP_MANIFEST = "assets/js/default/manifest.json"


def read_json(data: bytes, label: str):
    try:
        return json.loads(data.decode("utf-8"))
    except Exception as exc:  # pragma: no cover - diagnostic path
        raise RuntimeError(f"invalid JSON in {label}: {exc}") from exc


def json_bytes(value) -> bytes:
    return (json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def copy_zip_with_replacements(source: bytes, replacements: dict[str, bytes], label: str) -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(source), "r") as zin, zipfile.ZipFile(out, "w") as zout:
        names = zin.namelist()
        for info in zin.infolist():
            data = replacements.get(info.filename, zin.read(info.filename))
            # Preserve compression, timestamps, permissions, and entry order.
            zout.writestr(info, data)
        if set(names) != set(replacements) | (set(names) - set(replacements)):
            raise AssertionError(f"unexpected ZIP state in {label}")
    return out.getvalue()


def patch_hap(hap_data: bytes) -> bytes:
    with zipfile.ZipFile(io.BytesIO(hap_data), "r") as z:
        config = read_json(z.read(HAP_CONFIG), f"entry-default.hap/{HAP_CONFIG}")
        manifest = read_json(z.read(HAP_MANIFEST), f"entry-default.hap/{HAP_MANIFEST}")

    app = config.setdefault("app", {})
    api = app.get("apiVersion") or {}
    config["app"]["apiVersion"] = {
        "compatible": api.get("compatible", 40000010),
        "releaseType": api.get("releaseType", "Release"),
        "target": api.get("target", 60101024),
    }
    config["app"].pop("appEnvironments", None)
    config["deviceConfig"] = {"liteWearable": {}}

    module = config.setdefault("module", {})
    module["package"] = "com.example.m3musicplayer"
    abilities = module.setdefault("abilities", [])
    if not abilities:
        raise RuntimeError("module.abilities is empty")
    ability = abilities[0]
    icon_id = ability.get("iconId")
    description_id = ability.get("descriptionId")
    label_id = ability.get("labelId")
    for key in ("srcPath", "srcLanguage"):
        ability.pop(key, None)
    ability["visible"] = True
    ability["skills"] = [{
        "entities": ["entity.system.home"],
        "actions": ["action.system.home"],
    }]
    # Keep the real compiler-generated resource IDs untouched.
    if icon_id is not None:
        ability["iconId"] = icon_id
    if description_id is not None:
        ability["descriptionId"] = description_id
    if label_id is not None:
        ability["labelId"] = label_id

    js = module.setdefault("js", [])
    if not js:
        raise RuntimeError("module.js is empty")
    js[0]["window"] = {"designWidth": 454, "autoDesignWidth": False}

    manifest["appName"] = "default"

    replacements = {
        HAP_CONFIG: json_bytes(config),
        HAP_MANIFEST: json_bytes(manifest),
    }
    return copy_zip_with_replacements(hap_data, replacements, "entry-default.hap")


def patch_app(source_path: Path, output_path: Path) -> None:
    with zipfile.ZipFile(source_path, "r") as zin:
        names = zin.namelist()
        if set(names) != APP_ENTRIES:
            raise RuntimeError(f"APP must contain exactly {sorted(APP_ENTRIES)}, got {sorted(names)}")
        hap = zin.read("entry-default.hap")
        pack = read_json(zin.read("pack.info"), "pack.info")
        pac = zin.read("pac.json")

    modules = pack.setdefault("summary", {}).setdefault("modules", [])
    if not modules:
        raise RuntimeError("pack.info summary.modules is empty")
    module = modules[0]
    module["apiVersion"] = {"compatible": 10, "target": 12, "releaseType": "Release"}
    abilities = module.setdefault("abilities", [])
    if not abilities:
        raise RuntimeError("pack.info summary.modules[0].abilities is empty")
    abilities[0]["visible"] = True

    patched_hap = patch_hap(hap)
    replacements = {
        "entry-default.hap": patched_hap,
        "pack.info": json_bytes(pack),
        "pac.json": pac,
    }
    with zipfile.ZipFile(source_path, "r") as zin, tempfile.NamedTemporaryFile(dir=output_path.parent, delete=False) as tmp:
        tmp_path = Path(tmp.name)
    try:
        # Re-open through the generic copier so outer entry order and metadata remain stable.
        with zipfile.ZipFile(source_path, "r") as zin, zipfile.ZipFile(tmp_path, "w") as zout:
            for info in zin.infolist():
                zout.writestr(info, replacements[info.filename])
        os.replace(tmp_path, output_path)
    finally:
        if tmp_path.exists():
            tmp_path.unlink()


def verify(path: Path) -> None:
    with zipfile.ZipFile(path, "r") as app_zip:
        assert set(app_zip.namelist()) == APP_ENTRIES
        pack = read_json(app_zip.read("pack.info"), "pack.info")
        hap_data = app_zip.read("entry-default.hap")
    with zipfile.ZipFile(io.BytesIO(hap_data), "r") as hap_zip:
        config = read_json(hap_zip.read(HAP_CONFIG), HAP_CONFIG)
        manifest = read_json(hap_zip.read(HAP_MANIFEST), HAP_MANIFEST)
    module = config["module"]
    ability = module["abilities"][0]
    pmod = pack["summary"]["modules"][0]
    assert config["app"]["apiVersion"] == {"compatible": 40000010, "releaseType": "Release", "target": 60101024}
    assert "appEnvironments" not in config["app"]
    assert config["deviceConfig"] == {"liteWearable": {}}
    assert module["package"] == "com.example.m3musicplayer"
    assert "srcPath" not in ability and "srcLanguage" not in ability
    assert ability["visible"] is True
    assert ability["skills"] == [{"entities": ["entity.system.home"], "actions": ["action.system.home"]}]
    assert module["js"][0]["window"] == {"designWidth": 454, "autoDesignWidth": False}
    assert manifest["appName"] == "default"
    assert pmod["apiVersion"] == {"compatible": 10, "target": 12, "releaseType": "Release"}
    assert pmod["abilities"][0]["visible"] is True
    print(json.dumps({"config": config, "manifest": manifest, "pack": pack}, ensure_ascii=False, indent=2))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    patch_app(args.input, args.output)
    verify(args.output)
    print(f"patched native APP: {args.input} -> {args.output}")


if __name__ == "__main__":
    main()
