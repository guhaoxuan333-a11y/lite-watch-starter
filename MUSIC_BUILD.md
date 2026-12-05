# Music 2.4 rebuild

This branch (`music-v2.4-rebuild`) uses the clean Music Player 2.4 source as the repository root `entry` module. It adds `.github/workflows/music-build.yml`, which builds with HarmonyOS Command Line Tools `6.1.1.280`, sanitizes the packed Lite Wearable `config.json`, verifies the outer `.app` archive, and uploads `music-v2.4-unsigned.app` as a GitHub Actions artifact.

Bundle name: `com.example.m3musicplayer`
Version: `2.4.0` / code `2040000`
