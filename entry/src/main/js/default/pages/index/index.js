import app from '@system.app';
import audio from '@system.audio';
import file from '@system.file';
import transfer from '../../common/transfer_stub.js';
// HarmonyOS Lite Wearable · v2.8.1 · 基于 v2.2 黄金架构重构（js/default）
var DIR = 'internal://app/music';
var CUR_PL_URI = 'internal://app/cur_playlist';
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

// 随包内置曲目（直读 /common/，纯 ASCII 路径防构建报错）
var BUILTIN_LIST = [
    { k: 'demo', t: 'M3 切片演示曲', a: '内置和弦切片', s: ['/common/demo_p0.wav', '/common/demo_p1.wav', '/common/demo_p2.wav', '/common/demo_p3.wav'] },
    { k: 'starlight', t: '星河漫步', a: '轻智能乐团', s: ['/common/starlight_p0.wav', '/common/starlight_p1.wav', '/common/starlight_p2.wav'] },
    { k: 'rainy', t: '微雨夜航', a: '晨曦合成器', s: ['/common/rainy.wav'] },
    { k: 'run', t: '晨跑节拍', a: '腕上律动', s: ['/common/run.wav'] }
];

var BUILTIN_LRC = {
    demo: '[00:00.00][#0]前奏 · 轻智能腕上 M3 律动\n[00:00.80]静态模糊背景与多边形进度条\n[00:01.50][#1]主歌 · 零 Seek 合规分段切片\n[00:02.30]旋转表冠可精准调节手表音量\n[00:03.00][#2]副歌 · 点此锚点立即跳转高潮\n[00:03.80]48KB 堆内存防 OOM 流式解析\n[00:04.50][#3]尾声 · 同步入驻系统播控中心\n[00:05.30]自然播完将自动切入下一首',
    starlight: '[00:00.00][#0]序曲 · 抬头望见腕间星河\n[00:01.00]五声音阶在表盘轻轻流淌\n[00:02.00][#1]漫游 · 穿过静谧的夜空轨道\n[00:03.00]点击蓝色锚点即可瞬移段落\n[00:04.00][#2]星海 · 留下一段轻盈的回响\n[00:05.00]在低功耗芯片上稳稳绽放',
    rainy: '[00:00.00]细雨落在深蓝色的表镜上\n[00:01.50]常规单文件同样支持同步歌词\n[00:03.00]静静聆听柔和的夜航和弦\n[00:04.50]无需切片也能顺滑播放到底',
    run: '[00:00.00]迎着清晨微风迈开第一步\n[00:01.50]稳健节拍陪你保持核心配速\n[00:03.00]播控中心常驻抬腕即可切歌\n[00:04.50]最后冲刺感受腕上音乐律动'
};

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

function isMp3(u) {
    if (!u || u.length < 5) return false;
    return u.substring(u.length - 4).toLowerCase() === '.mp3';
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
        status: '正在加载...',
        title: 'M3 切片演示曲',
        artist: '内置和弦切片',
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
        mMc: '仅沙箱 MP3 入驻',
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
    _isBuiltin: false,
    _destroyed: false,
    _lrcT: null,
    _lrcS: null,
    _lrcA: null,
    _lrcOff: 0,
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
        this._destroyed = false;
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
        this.initFs(false, true);
    },

    onShow() {
        this.applyCrownFocus();
        var s = this;
        setTimeout(function () {
            if (s._destroyed) return;
            s.drawPoly(s._prog < 0 ? 0 : s._prog, true);
        }, 80);
    },

    onHide() {
        this.releaseCrownFocus();
    },

    onDestroy() {
        this._destroyed = true;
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

    onSwipe(e) {
        if (!e || e.direction !== 'right') return;
        if (this.view === 3) this.backLrc();
        else if (this.view === 2 || this.view === 4 || this.view === 5) this.goMenu();
        else if (this.view === 1) this.goPlay();
        else if (this.view === 0) {
            try { app.terminate(); } catch (err) {}
        }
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
            if (s._destroyed) return;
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
        if (this._destroyed || this.view !== 0 || !this._px) return;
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
        audio.onplay = function () { if (s._destroyed) return; s._play = true; s.btnTxt = '暂停'; };
        audio.onpause = function () { if (s._destroyed) return; s._play = false; s.btnTxt = '播放'; };
        audio.onended = function () {
            if (s._destroyed || !s._segs) return;
            s._play = false;
            s.btnTxt = '播放';
            var segs = s._segs[s._idx];
            if (segs && s._segI + 1 < segs.length) {
                s.playSeg(s._segI + 1, true, true);
                return;
            }
        };
        audio.ontimeupdate = function () {
            if (s._destroyed || !s._segs) return;
            var off = (s._segOff && s._segOff[s._segI]) ? s._segOff[s._segI] : 0;
            var c = off + (audio.currentTime || 0);
            var ad = audio.duration || 0;
            var segs = s._segs[s._idx];
            var isMulti = Boolean(segs && segs.length > 1);
            if (ad > 0) {
                if (isMulti) {
                    if (off + ad > s._dur) s._dur = off + ad;
                } else if (s._dur <= 0) {
                    s._dur = ad;
                }
            }
            var d = s._dur;
            if (d > 0) {
                var pct = (c / d) * 100;
                if (pct > 100) pct = 100;
                s.drawPoly(pct, false);
            }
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
            if (s._destroyed) return;
            s._play = false;
            s.btnTxt = '播放';
            s.status = '请传 MP3 音频';
        };
    },

    initFs(fromM, forceReload) {
        var s = this;
        file.mkdir({
            uri: DIR,
            recursive: true,
            complete: function () {
                if (s._destroyed || !s._keys) return;
                s.scan(fromM, forceReload);
            }
        });
    },

    loadBuiltinList() {
        if (this._destroyed || !this._keys) return;
        this._isBuiltin = true;
        this._keys.length = 0;
        this._segs.length = 0;
        this._titles.length = 0;
        this._artists.length = 0;
        for (var i = 0; i < BUILTIN_LIST.length && this._keys.length < MAX_TRACKS; i++) {
            var b = BUILTIN_LIST[i];
            if (this.isSlice || b.s.length === 1) {
                this._keys.push(b.k);
                this._titles.push(b.t);
                this._artists.push(b.a);
                this._segs.push(b.s.slice(0));
            } else {
                for (var j = 0; j < b.s.length && this._keys.length < MAX_TRACKS; j++) {
                    this._keys.push(b.k + '_p' + j);
                    this._titles.push(b.t + ' #' + (j + 1));
                    this._artists.push(b.a);
                    this._segs.push([b.s[j]]);
                }
            }
        }
    },

    scan(fromM, forceReload) {
        var s = this;
        if (fromM) s.mScan = '扫描中...';
        file.list({
            uri: DIR,
            success: function (res) {
                if (s._destroyed || !s._keys) return;
                var fl = (res && res.fileList) ? res.fileList : [];
                s._isBuiltin = false;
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
                            var sp = meta.key.indexOf(' - ');
                            s._artists.push(sp > 0 ? meta.key.substring(0, sp) : '本地音频');
                            s._titles.push(sp > 0 ? meta.key.substring(sp + 3) : meta.key);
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
                if (s._segs.length === 0) s.loadBuiltinList();
                s.onScanned(fromM, forceReload);
            },
            fail: function () {
                if (s._destroyed || !s._keys) return;
                s.loadBuiltinList();
                s.onScanned(fromM, forceReload);
            }
        });
    },

    onScanned(fromM, forceReload) {
        if (this._destroyed || !this._segs) return;
        var n = this._segs.length;
        if (n === 0) {
            this.list = [];
            this.mList = '共 0 首';
            this.mScan = '未找到音频，点此重试';
            this.clearLrc();
            return;
        }
        if (this._idx >= n) this._idx = 0;
        this.mList = '共 ' + n + ' 首';
        this.mScan = this._isBuiltin ? '当前随包内置曲库' : (fromM ? ('已扫描 ' + n + ' 首本地音频') : '扫描沙箱目录');
        this.buildListView();
        this.syncCurPlaylist();
        if (forceReload || !this._play) this.load(this._idx, false);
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
        if (!this._lrcT) return;
        this._lrcT.length = 0;
        this._lrcS.length = 0;
        this._lrcA.length = 0;
        this._segOff.length = 0;
        this._ancSeg.length = 0;
        this._ancLbl.length = 0;
        this._lrcI = -1;
        this._lrcOff = 0;
        this.lrcMini = '♪ 暂无同步歌词';
        this.lrcP = '';
        this.lrcC = '暂无同步歌词';
        this.lrcN = '放入同名 .lrc 即可显示';
        this.mLrc = '当前暂无歌词';
        this.hasAnc = false;
        this.anchors = [];
    },

    applyParsedLrc(txt, singleSegId) {
        if (this._destroyed || !this._lrcT) return;
        parseLrcStream(txt, this._lrcT, this._lrcS, this._lrcA);
        var cnt = this._lrcT.length;
        if (cnt > 0) {
            this.mLrc = '已加载 ' + cnt + ' 句歌词';
            for (var i = 0; i < cnt; i++) {
                var sg = this._lrcA[i];
                if (sg >= 0 && sg < MAX_SEGS) {
                    if (this._segOff[sg] === undefined) this._segOff[sg] = this._lrcT[i];
                    if (this._ancSeg.length < MAX_ANCHOR_CHIPS) {
                        var line = this._lrcS[i];
                        var dot = line.indexOf('·');
                        var lbl = dot > 0 ? line.substring(0, dot) : line.substring(0, 4);
                        if (!lbl) lbl = '段' + (sg + 1);
                        this._ancSeg.push(sg);
                        this._ancLbl.push(lbl);
                    }
                }
            }
            var segs = this._segs ? this._segs[this._idx] : null;
            if (segs && segs.length > 1) {
                var estDur = this._lrcT[cnt - 1] + 1.5;
                if (estDur > this._dur) this._dur = estDur;
            } else if (singleSegId !== undefined && singleSegId >= 0 && this._segOff[singleSegId] !== undefined) {
                this._lrcOff = this._segOff[singleSegId];
            }
            this.syncLrc((this._segOff[this._segI] || 0) + (this._lrcOff || 0) + (audio.currentTime || 0), true);
            this.buildAnchors();
        }
    },

    buildAnchors() {
        if (!this.isSlice || !this._ancSeg || this._ancSeg.length === 0) {
            this.hasAnc = false;
            this.anchors = [];
            return;
        }
        var segs = this._segs ? this._segs[this._idx] : null;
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
        if (this._isBuiltin) {
            var bMeta = parseSegMeta(key);
            if (BUILTIN_LRC[bMeta.key]) this.applyParsedLrc(BUILTIN_LRC[bMeta.key], bMeta.seg);
            return;
        }
        var s = this;
        var expected = key;
        file.readText({
            uri: DIR + '/' + key + '.lrc',
            success: function (res) {
                if (s._destroyed || !s._keys || s._keys[s._idx] !== expected) return;
                s.applyParsedLrc(res ? res.text : '');
            },
            fail: function () {}
        });
    },

    syncCurPlaylist() {
        if (this._destroyed || this._isBuiltin) return;
        var n = this._segs ? this._segs.length : 0;
        if (n === 0) return;
        var lines = '';
        var defDur = 180;
        for (var i = 0; i < n; i++) {
            var segs = this._segs[i];
            if (!segs || segs.length === 0) continue;
            var t = safeCsv(this._titles[i], 30);
            var a = safeCsv(this._artists[i], 18);
            var dur = (i === this._idx && this._dur > 1) ? Math.floor(this._dur) : defDur;
            for (var j = 0; j < segs.length; j++) {
                var u = segs[j];
                if (!isMp3(u)) continue;
                var sl = u.lastIndexOf('/');
                var fn = sl >= 0 ? u.substring(sl + 1) : u;
                if (this.isMediaCenter) {
                    lines += fn + ',1,0,' + dur + ',' + t + ',' + a + ';';
                } else {
                    lines += fn + ',1,0,' + dur + ';';
                }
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
        if (this._destroyed || !this._segs) return;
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
            if (s._destroyed) return;
            if (s._dur > 0) {
                var pct = (off / s._dur) * 100;
                if (pct > 100) pct = 100;
                s.drawPoly(pct, true);
            } else {
                s.drawPoly(0, true);
            }
            s._lastSec = Math.floor(off);
            s._lastDur = Math.floor(s._dur);
            s.timeTxt = fmt(s._lastSec) + ' / ' + fmt(s._lastDur);
            s.syncLrc(off + (s._lrcOff || 0), true);
            s.buildAnchors();
        }, 0);
    },

    jumpAnc(chipIdx) {
        if (!this.isSlice || !this._ancSeg || chipIdx < 0 || chipIdx >= this._ancSeg.length) return;
        this.playSeg(this._ancSeg[chipIdx], true, false);
    },

    load(idx, auto) {
        if (this._destroyed || !this._segs) return;
        var n = this._segs.length;
        if (n === 0) return;
        this._idx = (idx + n) % n;
        this._segI = 0;
        this._dur = 0;
        this._lastSec = -1;
        this._lastDur = -1;
        this.title = this._titles[this._idx];
        this.artist = this._artists[this._idx];
        this.status = (this._isBuiltin ? '内置 · ' : '本地 · ') + (this._idx + 1) + ' / ' + n;
        this.buildListView();
        this.loadLrc(this._keys[this._idx]);
        this.playSeg(0, auto, false);
    },

    toggle() {
        if (!this._segs || this._segs.length === 0) { this.initFs(false, true); return; }
        if (this._play) {
            audio.pause();
        } else {
            var segs = this._segs[this._idx];
            if (!audio.src && segs && segs[this._segI]) audio.src = segs[this._segI];
            audio.play();
        }
    },

    prev() { if (this._segs && this._segs.length > 0) this.load(this._idx - 1, true); },
    next() { if (this._segs && this._segs.length > 0) this.load(this._idx + 1, true); },

    pick(i) {
        this.load(i, true);
        this.goPlay();
    },

    goPlay() {
        this.view = 0;
        this.applyCrownFocus();
        var s = this;
        setTimeout(function () {
            if (s._destroyed) return;
            s.drawPoly(s._prog < 0 ? 0 : s._prog, true);
        }, 60);
    },

    goMenu() { this.view = 1; this.applyCrownFocus(); },
    goList() { this.buildListView(); this.view = 2; this.applyCrownFocus(); },
    goAbout() { this.view = 4; this.applyCrownFocus(); },
    goSync() { this.view = 5; this.applyCrownFocus(); },
    openLrcP() { this._retM = false; this.view = 3; this.applyCrownFocus(); },
    openLrcM() { this._retM = true; this.view = 3; this.applyCrownFocus(); },
    backLrc() { if (this._retM) this.goMenu(); else this.goPlay(); },
    rescan() { this.initFs(true, false); },

    initTransfer() {
        var s = this;
        transfer.init({
            onStatus: function (msg, listening) {
                if (s._destroyed) return;
                s.syncStatus = msg;
                s.syncBtnTxt = listening ? '停止监听' : '开启监听';
                s.mSync = listening ? '监听中 · 预留接口' : '预留 P2P 接口';
            },
            onFileReceived: function (uri, name) {
                if (s._destroyed) return;
                s.syncStatus = '已接收: ' + name;
                s.scan(false, false);
            },
            onError: function (err) {
                if (s._destroyed) return;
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
        try { audio.stop(); } catch (err) {}
        this._play = false;
        this.btnTxt = '播放';
        this._idx = 0;
        this._segI = 0;
        this.scan(false, true);
    },

    onMediaCenterSw(e) {
        this.isMediaCenter = Boolean(e && e.checked);
        this.mMc = this.isMediaCenter ? '仅沙箱 MP3 入驻' : '已关闭入驻';
        this.syncCurPlaylist();
    },

    onVolChange(e) {
        if (!e) return;
        var raw = (e.value !== undefined) ? e.value : e.progress;
        if (raw === undefined) return;
        var v = Math.max(0, Math.min(100, Math.round(raw)));
        this.vol = v;
        this.volTxt = '音量 ' + v + '%';
        this.showVol = true;
        try { audio.volume = v / 100; } catch (err) {}
        var s = this;
        if (this._volTmr) clearTimeout(this._volTmr);
        this._volTmr = setTimeout(function () {
            s._volTmr = null;
            if (s._destroyed) return;
            s.showVol = false;
        }, 1400);
    }
};
