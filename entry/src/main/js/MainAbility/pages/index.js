import audio from '@system.audio';
import file from '@system.file';
import transfer from '../../common/transfer_stub.js';
// HarmonyOS 5.0 Lite Wearable · 48 KB 堆内存防 OOM · 官方播控中心 + 手机传输预留接口 (v2.4.0)
var DIR = 'internal://app/music';
var CUR_PL_URI = 'internal://app/cur_playlist';
var RAW_PFX = 'internal://app/rawfile/';
var DEMO_FILES = [
    'demo_p0.wav', 'demo_p1.wav', 'demo_p2.wav', 'demo_p3.wav', 'demo.lrc',
    'starlight_p0.wav', 'starlight_p1.wav', 'starlight_p2.wav', 'starlight.lrc',
    'rainy.wav', 'rainy.lrc',
    'run.wav', 'run.lrc'
];
var MAX_TRACKS = 16;
var MAX_SEGS = 8;
var MAX_LRC = 80;
var MAX_LRC_CHARS = 6144;
var MAX_LINE_LEN = 32;
var MAX_ANCHOR_CHIPS = 4;
var POLY_SIDES = 16;
var POLY_CX = 227;
var POLY_CY = 227;
var POLY_R = 212;

function fmt(s) {
    if (!s || s < 0) return '00:00';
    var m = Math.floor(s / 60);
    var r = Math.floor(s % 60);
    return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
}

function isAudio(u) {
    if (!u || u.length < 5) return false;
    var e = u.substring(u.length - 4).toLowerCase();
    return e === '.mp3' || e === '.wav' || e === '.aac' || e === '.m4a';
}

function parseSegMeta(base) {
    var n = base.length;
    if (n > 3 && base.charAt(n - 3) === '_' && base.charAt(n - 2) === 'p') {
        var d = base.charCodeAt(n - 1) - 48;
        if (d >= 0 && d < MAX_SEGS) {
            return { key: base.substring(0, n - 3), seg: d };
        }
    }
    return { key: base, seg: -1 };
}

function mapDemoMeta(key) {
    if (key === 'demo') return { t: 'M3 切片演示曲', a: '内置和弦切片' };
    if (key === 'starlight') return { t: '星河漫步', a: '轻智能乐团' };
    if (key === 'rainy') return { t: '微雨夜航', a: '晨曦合成器' };
    if (key === 'run') return { t: '晨跑节拍', a: '腕上律动' };
    return null;
}

function safeCsv(str, maxLen) {
    if (!str) return '未知';
    var out = '';
    var n = str.length > maxLen ? maxLen : str.length;
    for (var i = 0; i < n; i++) {
        var ch = str.charAt(i);
        out += (ch === ',' || ch === ';') ? ' ' : ch;
    }
    return out ? out : '未知';
}

function parseLrcStream(txt, outT, outS, outA) {
    outT.length = 0;
    outS.length = 0;
    outA.length = 0;
    if (!txt) return;
    var len = txt.length;
    if (len > MAX_LRC_CHARS) len = MAX_LRC_CHARS;
    var pos = 0;
    var lastT = -1;
    var needSort = false;
    while (pos < len && outT.length < MAX_LRC) {
        var nl = txt.indexOf('\n', pos);
        if (nl < 0 || nl > len) nl = len;
        var end = nl;
        if (end > pos && txt.charCodeAt(end - 1) === 13) end--;
        if (end - pos > 6 && txt.charCodeAt(pos) === 91) {
            var rb = txt.indexOf(']', pos + 1);
            if (rb > pos + 3 && rb < end) {
                var cl = txt.indexOf(':', pos + 1);
                if (cl > pos + 1 && cl < rb) {
                    var mm = parseInt(txt.substring(pos + 1, cl), 10);
                    var ss = parseFloat(txt.substring(cl + 1, rb));
                    if (!isNaN(mm) && !isNaN(ss)) {
                        var cs = rb + 1;
                        var segId = -1;
                        if (cs + 3 < end && txt.charCodeAt(cs) === 91 && txt.charCodeAt(cs + 1) === 35) {
                            var ab = txt.indexOf(']', cs + 2);
                            if (ab > cs + 2 && ab < end) {
                                var sv = parseInt(txt.substring(cs + 2, ab), 10);
                                if (!isNaN(sv) && sv >= 0 && sv < MAX_SEGS) segId = sv;
                                cs = ab + 1;
                            }
                        }
                        while (cs < end && txt.charCodeAt(cs) === 32) cs++;
                        if (cs < end) {
                            var ce = (end - cs > MAX_LINE_LEN) ? (cs + MAX_LINE_LEN) : end;
                            var sec = mm * 60 + ss;
                            if (sec < lastT) needSort = true;
                            lastT = sec;
                            outT.push(sec);
                            outS.push(txt.substring(cs, ce));
                            outA.push(segId);
                        }
                    }
                }
            }
        }
        pos = nl + 1;
    }
    if (needSort) {
        for (var i = 1; i < outT.length; i++) {
            var kt = outT[i];
            var ks = outS[i];
            var ka = outA[i];
            var j = i - 1;
            while (j >= 0 && outT[j] > kt) {
                outT[j + 1] = outT[j];
                outS[j + 1] = outS[j];
                outA[j + 1] = outA[j];
                j--;
            }
            outT[j + 1] = kt;
            outS[j + 1] = ks;
            outA[j + 1] = ka;
        }
    }
}

export default {
    data: {
        view: 0,
        status: '正在扫描...',
        title: '暂无音频',
        artist: 'internal://app/music',
        lrcMini: '♪ 暂无同步歌词',
        lrcP: '',
        lrcC: '暂无同步歌词',
        lrcN: '放入同名 .lrc 即可显示',
        btnTxt: '播放',
        timeTxt: '00:00 / 00:00',
        mLrc: '当前暂无歌词',
        mList: '共 0 首',
        mScan: '扫描沙箱目录',
        mLoop: '列表循环',
        mSlice: '已开启锚点',
        mMc: '系统播控中心展示',
        mSync: '预留 P2P 接口',
        syncStatus: '待接入 Wear Engine',
        syncBtnTxt: '开启监听',
        isLoop: false,
        isSlice: true,
        isMediaCenter: true,
        vol: 70,
        showVol: false,
        volTxt: '音量 70%',
        hasAnc: false,
        anchors: [],
        list: []
    },

    _keys: null,
    _segs: null,
    _titles: null,
    _artists: null,
    _lrcT: null,
    _lrcS: null,
    _lrcA: null,
    _segOff: null,
    _ancSeg: null,
    _ancLbl: null,
    _px: null,
    _py: null,
    _lrcI: -1,
    _idx: 0,
    _segI: 0,
    _dur: 0,
    _prog: -1,
    _lastSec: -1,
    _lastDur: -1,
    _volTmr: null,
    _uiTmr: null,
    _play: false,
    _retM: false,
    _plFlip: false,

    onInit() {
        this._keys = [];
        this._segs = [];
        this._titles = [];
        this._artists = [];
        this._lrcT = [];
        this._lrcS = [];
        this._lrcA = [];
        this._segOff = [];
        this._ancSeg = [];
        this._ancLbl = [];
        this._px = [];
        this._py = [];
        for (var i = 0; i <= POLY_SIDES; i++) {
            var a = -Math.PI / 2 + (i / POLY_SIDES) * Math.PI * 2;
            this._px.push(Math.round(POLY_CX + Math.cos(a) * POLY_R));
            this._py.push(Math.round(POLY_CY + Math.sin(a) * POLY_R));
        }
        this.bindAudio();
        this.initTransfer();
        this.initFs(false);
    },

    onShow() {
        this.applyCrownFocus();
        this.drawPoly(this._prog < 0 ? 0 : this._prog, true);
    },

    onHide() {
        this.releaseCrownFocus();
    },

    onDestroy() {
        this.releaseCrownFocus();
        transfer.destroy();
        if (this._volTmr) { clearTimeout(this._volTmr); this._volTmr = null; }
        if (this._uiTmr) { clearTimeout(this._uiTmr); this._uiTmr = null; }
        this._keys = null;
        this._segs = null;
        this._titles = null;
        this._artists = null;
        this._lrcT = null;
        this._lrcS = null;
        this._lrcA = null;
        this._segOff = null;
        this._ancSeg = null;
        this._ancLbl = null;
        this._px = null;
        this._py = null;
        try {
            audio.stop();
            audio.onplay = null;
            audio.onpause = null;
            audio.onended = null;
            audio.ontimeupdate = null;
            audio.onerror = null;
        } catch (e) {}
    },

    releaseCrownFocus() {
        var refs = this.$refs;
        if (!refs) return;
        var ks = ['volSlider', 'lrcVolSlider', 'menuList', 'trackList', 'aboutList', 'syncList'];
        for (var i = 0; i < ks.length; i++) {
            try {
                var el = refs[ks[i]];
                if (el && el.rotation) el.rotation({ focus: false });
            } catch (e) {}
        }
    },

    applyCrownFocus() {
        var s = this;
        this.releaseCrownFocus();
        setTimeout(function () {
            var refs = s.$refs;
            if (!refs) return;
            var target = null;
            if (s.view === 0) target = refs.volSlider;
            else if (s.view === 1) target = refs.menuList;
            else if (s.view === 2) target = refs.trackList;
            else if (s.view === 3) target = refs.lrcVolSlider;
            else if (s.view === 4) target = refs.aboutList;
            else if (s.view === 5) target = refs.syncList;
            try {
                if (target && target.rotation) target.rotation({ focus: true });
            } catch (e) {}
        }, 60);
    },

    drawPoly(pct, force) {
        if (this.view !== 0 || !this._px) return;
        var p = Math.max(0, Math.min(100, Math.floor(pct || 0)));
        if (!force && p === this._prog) return;
        this._prog = p;
        try {
            var cv = this.$refs ? this.$refs.polyCanvas : null;
            if (!cv || !cv.getContext) return;
            var ctx = cv.getContext('2d');
            if (!ctx) return;
            var px = this._px;
            var py = this._py;
            ctx.clearRect(0, 0, 454, 454);
            ctx.lineWidth = 10;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.strokeStyle = '#2A3242';
            ctx.beginPath();
            ctx.moveTo(px[0], py[0]);
            for (var i = 1; i <= POLY_SIDES; i++) ctx.lineTo(px[i], py[i]);
            ctx.stroke();
            if (p > 0) {
                var exact = (p / 100) * POLY_SIDES;
                var full = Math.floor(exact);
                var rem = exact - full;
                ctx.strokeStyle = '#A8C7FA';
                ctx.beginPath();
                ctx.moveTo(px[0], py[0]);
                for (var k = 1; k <= full && k <= POLY_SIDES; k++) ctx.lineTo(px[k], py[k]);
                if (full < POLY_SIDES && rem > 0.01) {
                    ctx.lineTo(px[full] + (px[full + 1] - px[full]) * rem, py[full] + (py[full + 1] - py[full]) * rem);
                }
                ctx.stroke();
            }
        } catch (e) {}
    },

    bindAudio() {
        var s = this;
        audio.onplay = function () { s._play = true; s.btnTxt = '暂停'; };
        audio.onpause = function () { s._play = false; s.btnTxt = '播放'; };
        audio.onended = function () {
            s._play = false;
            s.btnTxt = '播放';
            var segs = s._segs[s._idx];
            if (segs && s._segI + 1 < segs.length) {
                s.playSeg(s._segI + 1, true, true);
                return;
            }
            if (s.isLoop && s._segs.length > 0) s.playSeg(0, true, true);
            else if (s._segs.length > 1) s.next();
            else s.playSeg(0, false, true);
        };
        audio.ontimeupdate = function () {
            var off = (s._segOff && s._segOff[s._segI]) ? s._segOff[s._segI] : 0;
            var c = off + (audio.currentTime || 0);
            var d = s._dur;
            if (d <= 0) {
                var ad = audio.duration || 0;
                if (ad > 0) {
                    var segs = s._segs[s._idx];
                    d = (segs && segs.length > 1) ? (off + ad) : ad;
                    s._dur = d;
                }
            }
            if (d > 0) s.drawPoly((c / d) * 100, false);
            var cSec = Math.floor(c);
            var dSec = Math.floor(d);
            if (cSec !== s._lastSec || dSec !== s._lastDur) {
                s._lastSec = cSec;
                s._lastDur = dSec;
                s.timeTxt = fmt(cSec) + ' / ' + fmt(dSec);
            }
            s.syncLrc(c, false);
        };
        audio.onerror = function () {
            s._play = false;
            s.btnTxt = '播放';
            s.status = '播放失败';
        };
    },

    initFs(fromM) {
        var s = this;
        file.mkdir({
            uri: DIR,
            recursive: true,
            success: function () { s.cpList(0, fromM); },
            fail: function () { s.cpList(0, fromM); }
        });
    },

    cpList(i, fromM) {
        if (i >= DEMO_FILES.length) { this.scan(fromM); return; }
        var s = this;
        var fn = DEMO_FILES[i];
        var dst = DIR + '/' + fn;
        var next = function () { s.cpList(i + 1, fromM); };
        file.access({
            uri: dst,
            success: next,
            fail: function () {
                file.copy({ srcUri: RAW_PFX + fn, dstUri: dst, success: next, fail: next });
            }
        });
    },

    scan(fromM) {
        var s = this;
        if (fromM) s.mScan = '扫描中...';
        file.list({
            uri: DIR,
            success: function (res) {
                var fl = (res && res.fileList) ? res.fileList : [];
                s._keys.length = 0;
                s._segs.length = 0;
                s._titles.length = 0;
                s._artists.length = 0;
                var rawMap = [];
                for (var i = 0; i < fl.length; i++) {
                    var it = fl[i];
                    if (it && it.type === 'file' && isAudio(it.uri)) {
                        var u = it.uri;
                        var sl = u.lastIndexOf('/');
                        var fn = sl >= 0 ? u.substring(sl + 1) : u;
                        var dt = fn.lastIndexOf('.');
                        var base = dt > 0 ? fn.substring(0, dt) : fn;
                        var meta = s.isSlice ? parseSegMeta(base) : { key: base, seg: -1 };
                        var idx = -1;
                        for (var k = 0; k < s._keys.length; k++) {
                            if (s._keys[k] === meta.key) { idx = k; break; }
                        }
                        if (idx < 0) {
                            if (s._keys.length >= MAX_TRACKS) continue;
                            idx = s._keys.length;
                            s._keys.push(meta.key);
                            rawMap.push([]);
                            var dm = mapDemoMeta(meta.key);
                            if (dm) {
                                s._titles.push(dm.t);
                                s._artists.push(dm.a);
                            } else {
                                var sp = meta.key.indexOf(' - ');
                                s._artists.push(sp > 0 ? meta.key.substring(0, sp) : '本地音频');
                                s._titles.push(sp > 0 ? meta.key.substring(sp + 3) : meta.key);
                            }
                        }
                        var slot = meta.seg >= 0 ? meta.seg : 0;
                        rawMap[idx][slot] = u;
                    }
                }
                for (var m = 0; m < rawMap.length; m++) {
                    var compact = [];
                    for (var c = 0; c < rawMap[m].length; c++) {
                        if (rawMap[m][c]) compact.push(rawMap[m][c]);
                    }
                    s._segs.push(compact);
                }
                s.onScanned(fromM);
            },
            fail: function () {
                s._keys.length = 0;
                s._segs.length = 0;
                s.onScanned(fromM);
            }
        });
    },

    onScanned(fromM) {
        var n = this._segs.length;
        if (n === 0) {
            this.list = [];
            this.mList = '共 0 首';
            this.mScan = '未找到音频，点此重试';
            this.title = '未找到本地音频';
            this.status = '空列表';
            this.clearLrc();
            return;
        }
        if (this._idx >= n) this._idx = 0;
        this.mList = '共 ' + n + ' 首';
        this.mScan = fromM ? ('已扫描 ' + n + ' 首音频') : '扫描沙箱目录';
        this.buildListView();
        this.syncCurPlaylist();
        if (!this._play) this.load(this._idx, false);
    },

    buildListView() {
        var arr = [];
        var n = this._titles ? this._titles.length : 0;
        for (var i = 0; i < n; i++) {
            arr.push({
                n: (i === this._idx ? '▶ ' : (i + 1) + '. ') + this._titles[i],
                c: i === this._idx ? '#0A59F7' : '#1C1C1E'
            });
        }
        this.list = arr;
    },

    clearLrc() {
        this._lrcT.length = 0;
        this._lrcS.length = 0;
        this._lrcA.length = 0;
        this._segOff.length = 0;
        this._ancSeg.length = 0;
        this._ancLbl.length = 0;
        this._lrcI = -1;
        this.lrcMini = '♪ 暂无同步歌词';
        this.lrcP = '';
        this.lrcC = '暂无同步歌词';
        this.lrcN = '放入同名 .lrc 即可显示';
        this.mLrc = '当前暂无歌词';
        this.hasAnc = false;
        this.anchors = [];
    },

    buildAnchors() {
        if (!this.isSlice || !this._ancSeg || this._ancSeg.length === 0) {
            this.hasAnc = false;
            this.anchors = [];
            return;
        }
        var segs = this._segs[this._idx];
        if (!segs || segs.length < 2) {
            this.hasAnc = false;
            this.anchors = [];
            return;
        }
        var out = [];
        for (var i = 0; i < this._ancSeg.length && out.length < MAX_ANCHOR_CHIPS; i++) {
            var sg = this._ancSeg[i];
            if (sg >= 0 && sg < segs.length) {
                out.push({
                    t: this._ancLbl[i],
                    c: sg === this._segI ? '#0A59F7' : '#262629'
                });
            }
        }
        this.hasAnc = out.length > 0;
        this.anchors = out;
    },

    loadLrc(key) {
        this.clearLrc();
        if (!key) return;
        var s = this;
        var expected = key;
        file.readText({
            uri: DIR + '/' + key + '.lrc',
            success: function (res) {
                if (!s._keys || s._keys[s._idx] !== expected) return;
                parseLrcStream(res ? res.text : '', s._lrcT, s._lrcS, s._lrcA);
                var cnt = s._lrcT.length;
                if (cnt > 0) {
                    s.mLrc = '已加载 ' + cnt + ' 句歌词';
                    for (var i = 0; i < cnt; i++) {
                        var sg = s._lrcA[i];
                        if (sg >= 0 && sg < MAX_SEGS) {
                            if (s._segOff[sg] === undefined) s._segOff[sg] = s._lrcT[i];
                            if (s._ancSeg.length < MAX_ANCHOR_CHIPS) {
                                var txt = s._lrcS[i];
                                var dot = txt.indexOf('·');
                                var lbl = dot > 0 ? txt.substring(0, dot) : txt.substring(0, 4);
                                if (!lbl) lbl = '段' + (sg + 1);
                                s._ancSeg.push(sg);
                                s._ancLbl.push(lbl);
                            }
                        }
                    }
                    s.syncLrc((s._segOff[s._segI] || 0) + (audio.currentTime || 0), true);
                    s.buildAnchors();
                }
            },
            fail: function () {}
        });
    },

    syncCurPlaylist() {
        var n = this._segs ? this._segs.length : 0;
        if (n === 0) return;
        var lines = '';
        var defDur = 180;
        for (var i = 0; i < n; i++) {
            var segs = this._segs[i];
            if (!segs || segs.length === 0) continue;
            var u = segs[0];
            var sl = u.lastIndexOf('/');
            var fn = sl >= 0 ? u.substring(sl + 1) : u;
            var dur = (i === this._idx && this._dur > 1) ? Math.floor(this._dur) : defDur;
            if (this.isMediaCenter) {
                var t = safeCsv(this._titles[i], 30);
                var a = safeCsv(this._artists[i], 18);
                lines += fn + ',1,0,' + dur + ',' + t + ',' + a + ';';
            } else {
                lines += fn + ',1,0,' + dur + ';';
            }
        }
        if (!lines) return;
        this._plFlip = !this._plFlip;
        var plName = this._plFlip ? 'playlist_a' : 'playlist_b';
        file.writeText({
            uri: 'internal://app/' + plName,
            text: lines,
            success: function () {
                file.writeText({ uri: CUR_PL_URI, text: plName });
            }
        });
    },

    syncLrc(sec, force) {
        var ts = this._lrcT;
        var ss = this._lrcS;
        if (!ts || ts.length === 0) return;
        var f = 0;
        if (!force && this._lrcI >= 0 && this._lrcI < ts.length && sec + 0.1 >= ts[this._lrcI]) {
            f = this._lrcI;
            while (f + 1 < ts.length && sec + 0.1 >= ts[f + 1]) f++;
        } else {
            for (var i = 0; i < ts.length; i++) {
                if (sec + 0.1 >= ts[i]) f = i;
                else break;
            }
        }
        if (f !== this._lrcI || force) {
            this._lrcI = f;
            this.lrcP = f > 0 ? ss[f - 1] : '';
            this.lrcC = ss[f];
            this.lrcN = (f + 1 < ss.length) ? ss[f + 1] : '';
            this.lrcMini = '♪ ' + ss[f];
        }
    },

    playSeg(segIdx, auto, fromEnded) {
        var segs = this._segs[this._idx];
        if (!segs || segIdx < 0 || segIdx >= segs.length) return;
        this._segI = segIdx;
        try {
            if (!fromEnded) audio.stop();
            audio.src = segs[segIdx];
            if (auto) {
                audio.play();
            } else {
                this._play = false;
                this.btnTxt = '播放';
            }
        } catch (e) {
            this.status = '音频未就绪';
        }
        var off = (this._segOff && this._segOff[segIdx]) ? this._segOff[segIdx] : 0;
        var s = this;
        if (this._uiTmr) clearTimeout(this._uiTmr);
        this._uiTmr = setTimeout(function () {
            s._uiTmr = null;
            if (s._dur > 0) s.drawPoly((off / s._dur) * 100, true);
            else s.drawPoly(0, true);
            s._lastSec = Math.floor(off);
            s._lastDur = Math.floor(s._dur);
            s.timeTxt = fmt(s._lastSec) + ' / ' + fmt(s._lastDur);
            s.syncLrc(off, true);
            s.buildAnchors();
        }, 0);
    },

    jumpAnc(chipIdx) {
        if (!this.isSlice || !this._ancSeg || chipIdx < 0 || chipIdx >= this._ancSeg.length) return;
        this.playSeg(this._ancSeg[chipIdx], true, false);
    },

    load(idx, auto) {
        var n = this._segs.length;
        if (n === 0) return;
        this._idx = (idx + n) % n;
        this._segI = 0;
        this._dur = 0;
        this._lastSec = -1;
        this._lastDur = -1;
        this.title = this._titles[this._idx];
        this.artist = this._artists[this._idx];
        this.status = '本地 · ' + (this._idx + 1) + ' / ' + n;
        this.buildListView();
        this.loadLrc(this._keys[this._idx]);
        this.playSeg(0, auto, false);
    },

    toggle() {
        if (this._segs.length === 0) { this.initFs(false); return; }
        if (this._play) {
            audio.pause();
        } else {
            var segs = this._segs[this._idx];
            if (!audio.src && segs && segs[this._segI]) audio.src = segs[this._segI];
            audio.play();
        }
    },

    prev() { if (this._segs.length > 0) this.load(this._idx - 1, true); },
    next() { if (this._segs.length > 0) this.load(this._idx + 1, true); },

    pick(i) {
        this.load(i, true);
        this.goPlay();
    },

    goPlay() {
        this.view = 0;
        this.applyCrownFocus();
        var s = this;
        setTimeout(function () { s.drawPoly(s._prog < 0 ? 0 : s._prog, true); }, 50);
    },

    goMenu() { this.view = 1; this.applyCrownFocus(); },
    goList() { this.buildListView(); this.view = 2; this.applyCrownFocus(); },
    goAbout() { this.view = 4; this.applyCrownFocus(); },
    goSync() { this.view = 5; this.applyCrownFocus(); },
    openLrcP() { this._retM = false; this.view = 3; this.applyCrownFocus(); },
    openLrcM() { this._retM = true; this.view = 3; this.applyCrownFocus(); },
    backLrc() { if (this._retM) this.goMenu(); else this.goPlay(); },
    rescan() { this.initFs(true); },

    initTransfer() {
        var s = this;
        transfer.init({
            onStatus: function (msg, listening) {
                s.syncStatus = msg;
                s.syncBtnTxt = listening ? '停止监听' : '开启监听';
                s.mSync = listening ? '监听中 · 预留接口' : '预留 P2P 接口';
            },
            onFileReceived: function (uri, name) {
                s.syncStatus = '已接收: ' + name;
                s.scan(false);
            },
            onError: function (err) {
                s.syncStatus = err || '传输异常';
            }
        });
    },

    toggleSyncListen() {
        if (transfer.isListening()) transfer.stopListening();
        else transfer.startListening();
    },

    onLoopSw(e) {
        this.isLoop = Boolean(e && e.checked);
        this.mLoop = this.isLoop ? '单曲循环' : '列表循环';
    },

    onSliceSw(e) {
        this.isSlice = Boolean(e && e.checked);
        this.mSlice = this.isSlice ? '已开启锚点' : '单文件顺播';
        this.scan(false);
    },

    onMediaCenterSw(e) {
        this.isMediaCenter = Boolean(e && e.checked);
        this.mMc = this.isMediaCenter ? '系统播控中心展示' : '已关闭入驻';
        this.syncCurPlaylist();
    },

    onVolChange(e) {
        if (!e || e.progress === undefined) return;
        var v = Math.max(0, Math.min(100, Math.round(e.progress)));
        this.vol = v;
        this.volTxt = '音量 ' + v + '%';
        this.showVol = true;
        try { audio.volume = v / 100; } catch (err) {}
        var s = this;
        if (this._volTmr) clearTimeout(this._volTmr);
        this._volTmr = setTimeout(function () {
            s.showVol = false;
            s._volTmr = null;
        }, 1400);
    }
};