import app from '@system.app';
import audio from '@system.audio';
import file from '@system.file';
import transfer from '../../common/transfer_stub.js';
// HarmonyOS Lite Wearable · v2.8.2 · GT 5 真机实测修复版（js/default）
var DIR = 'internal://app/music';
var RAW_MP3 = 'internal://app/rawfile/usr_0.mp3';
var DST_MP3 = 'internal://app/music/usr_0.mp3';
var CUR_PL_URI = 'internal://app/cur_playlist';
var MAX_TRACKS = 16;
var MAX_SEGS = 8;
var MAX_LRC = 100;
var MAX_LRC_CHARS = 6144;
var MAX_LINE_LEN = 48;
var MAX_ANCHOR_CHIPS = 4;

// 随包内置曲目（直读 /common/，纯 ASCII 路径防构建报错）
var BUILTIN_LIST = [
    { k: 'usr_0', t: 'Apologize', a: 'OneRepublic', s: [DST_MP3] }
];

var BUILTIN_LRC = { usr_0: '[00:33.99]Got me ten feet off the ground\n[00:40.28]And I\'m hearing what you say\n[00:42.47]But I just can\'t make a sound\n[00:47.57]You tell me that you need me\n[00:50.87]Then you go and cut me down, but wait\n[00:56.26]You tell me that you\'re sorry\n[00:58.54]Didn\'t think I\'d turn around, and say...\n[01:04.83]That it\'s too late to apologize, it\'s too late\n[01:11.94]I said it\'s too late to apologize, it\'s too late\n[01:21.45]Too late, oh\n[01:28.15]I\'d take another chance, take a fall\n[01:31.85]Take a shot for you\n[01:37.08]And I need you like a heart needs a beat\n[01:40.49]But it\'s nothing new, yeah yeah\n[01:46.39]I loved you with a fire red, now it\'s turning blue\n[01:52.49]And you say sorry like the angel\n[01:56.39]Heaven let me think was you\n[01:59.79]But I\'m afraid...\n[02:02.79]It\'s too late to apologize, it\'s too late\n[02:09.23]I said it\'s too late to apologize, it\'s too late, whoa whoa\n[02:35.37]It\'s too late to apologize, it\'s too late\n[02:44.50]I said it\'s too late to apologize, it\'s too late\n[02:53.20]I said it\'s too late to apologize, yeah, too late\n[03:00.77]I said it\'s too late to apologize, yeah, too late\n[03:13.94]Got me ten feet off the ground...' };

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
        prog: 0,
        status: '正在加载...',
        title: "Apologize",
        artist: "OneRepublic",
        lrcMini: '暂无同步歌词',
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

    onInit() {
        // Lite Wearable 框架不会自动复制 export 顶层字段，必须在 onInit 全量显式初始化
        this._destroyed = false;
        this._isBuiltin = false;
        this._keys = [];
        this._segs = [];
        this._titles = [];
        this._artists = [];
        this._lrcT = [];
        this._lrcS = [];
        this._lrcA = [];
        this._lrcOff = 0;
        this._segOff = [];
        this._ancSeg = [];
        this._ancLbl = [];
        this._lrcI = -1;
        this._idx = 0;
        this._segI = 0;
        this._dur = 0;
        this._prog = 0;
        this._lastSec = -1;
        this._lastDur = -1;
        this._volTmr = null;
        this._uiTmr = null;
        this._play = false;
        this._srcReadOk = false;
        this._lastErr = false;
        this._paused = false;
        this._diagTmr = null;
        this._activeSrc = '';
        this._syncTmr = null;
        this._lastTickTs = 0;
        this._ignoreStopUntil = 0;
        this._lrcKeyLoaded = '';
        this._playSeq = 0;
        this._stepTmr = null;
        this._resumingUri = '';
        this._curAudioSec = 0;
        this._justCopied = false;
        this._initBusy = false;
        this._initSeq = 0;
        this._healing = false;
        this._copying = false;
        this._copyErr = '';
        this._plErr = '';
        this._cpTmr = null;
        this._retM = false;
        this._plFlip = false;
        this.bindAudio();
        this.initTransfer();
        this.initFs(false, true);
    },

    onShow() {
        this.applyCrownFocus();
        if (this._segs && this._segs.length > 0 && !this._copying && !this._initBusy && !this._justCopied && !this._stepTmr && !this._healing) this.syncFromAudioService(null);
    },

    onHide() {
        this.releaseCrownFocus();
        this.stopSyncPoll();
    },

    onDestroy() {
        this._destroyed = true;
        this.releaseCrownFocus();
        transfer.destroy();
        this.stopSyncPoll();
        if (this._volTmr) { clearTimeout(this._volTmr); this._volTmr = null; }
        if (this._uiTmr) { clearTimeout(this._uiTmr); this._uiTmr = null; }
        this.cancelPendingPlay();
        this._initSeq = (this._initSeq || 0) + 1;
        this._initBusy = false;
        if (this._cpTmr) { clearTimeout(this._cpTmr); this._cpTmr = null; }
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
        try {
            audio.onplay = null;
            audio.onpause = null;
            audio.onstop = null;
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

    setProg(pct) {
        if (this._destroyed) return;
        var p = Math.max(0, Math.min(100, Math.floor(pct || 0)));
        if (p !== this._prog) {
            this._prog = p;
            this.prog = p;
        }
    },

    cancelPendingPlay() {
        if (this._diagTmr) { clearTimeout(this._diagTmr); this._diagTmr = null; }
        if (this._stepTmr) { clearTimeout(this._stepTmr); this._stepTmr = null; }
        this._resumingUri = '';
        this._healing = false;
        this._playSeq = (this._playSeq || 0) + 1;
    },

    idleStatusText() {
        if (this._plErr) return this._plErr;
        if (!this._segs || this._segs.length === 0) return '已停止';
        var segs = this._segs[this._idx];
        var u = (segs && segs[0]) ? segs[0] : '';
        if (u.indexOf('internal://') === 0) return '沙箱 · ' + (this._idx + 1) + ' / ' + this._segs.length;
        return '内置 · ' + (this._idx + 1) + ' / ' + this._segs.length;
    },

    syncNativeLoop() {
        var segs = (this._segs && this._segs[this._idx]) ? this._segs[this._idx] : null;
        var nativeLoop = Boolean(this.isLoop && (!segs || segs.length <= 1));
        try { audio.loop = nativeLoop; } catch (e) {}
    },

    matchTrackBySrc(src) {
        if (!src || !this._segs) return null;
        var slash = src.lastIndexOf('/');
        var fn = (slash >= 0 ? src.substring(slash + 1) : src).toLowerCase();
        for (var i = 0; i < this._segs.length; i++) {
            var segs = this._segs[i];
            if (!segs) continue;
            for (var j = 0; j < segs.length; j++) {
                var u = segs[j] || '';
                var us = u.lastIndexOf('/');
                var uFn = (us >= 0 ? u.substring(us + 1) : u).toLowerCase();
                if (u === src || uFn === fn) return { idx: i, segI: j };
            }
        }
        return null;
    },

    applyTimeUi(curSec, force) {
        this._curAudioSec = (typeof curSec === 'number' && !isNaN(curSec) && curSec >= 0) ? curSec : 0;
        var segs = this._segs ? this._segs[this._idx] : null;
        var isMulti = Boolean(segs && segs.length > 1);
        var off = (isMulti && this._segOff && this._segOff[this._segI]) ? this._segOff[this._segI] : 0;
        var c = off + ((typeof curSec === 'number' && !isNaN(curSec) && curSec > 0) ? curSec : 0);
        var d = this._dur || 0;
        if (d > 0) {
            var pct = (c / d) * 100;
            if (pct > 100) pct = 100;
            if (force) this._prog = -1;
            this.setProg(pct);
        } else {
            this.setProg(0);
        }
        var cSec = Math.floor(c);
        var dSec = Math.floor(d);
        if (force || cSec !== this._lastSec || dSec !== this._lastDur) {
            this._lastSec = cSec;
            this._lastDur = dSec;
            this.timeTxt = fmt(cSec) + ' / ' + fmt(dSec);
        }
        this.syncLrc(c + (this._lrcOff || 0), Boolean(force));
    },

    stopSyncPoll() {
        if (this._syncTmr) { clearInterval(this._syncTmr); this._syncTmr = null; }
    },

    startSyncPoll() {
        this.stopSyncPoll();
        if (this._destroyed) return;
        var s = this;
        this._syncTmr = setInterval(function () {
            if (s._destroyed || !s._play) { s.stopSyncPoll(); return; }
            if (Date.now() - s._lastTickTs < 1400) return;
            try {
                audio.getPlayState({
                    success: function (d) {
                        if (s._destroyed || !d || !s._segs || s._segs.length === 0) return;
                        if (d.state === 'play') {
                            var m = d.src ? s.matchTrackBySrc(d.src) : null;
                            if (d.src && !m) {
                                s._play = false;
                                s._paused = false;
                                s._activeSrc = '';
                                s.btnTxt = '播放';
                                s.stopSyncPoll();
                                s.status = s.idleStatusText();
                                return;
                            }
                            if (m && (m.idx !== s._idx || m.segI !== s._segI)) {
                                s.syncFromAudioService(null);
                                return;
                            }
                            if (typeof d.currentTime === 'number' && !isNaN(d.currentTime) && d.currentTime >= 0) s.applyTimeUi(d.currentTime, false);
                        } else if (d.state === 'pause') {
                            s._play = false;
                            s._paused = true;
                            s.btnTxt = '播放';
                            s.status = '已暂停';
                            s.stopSyncPoll();
                            if (typeof d.currentTime === 'number' && !isNaN(d.currentTime) && d.currentTime >= 0) s.applyTimeUi(d.currentTime, true);
                        } else if (d.state === 'stop') {
                            s._play = false;
                            s._paused = false;
                            s._activeSrc = '';
                            s.btnTxt = '播放';
                            s.stopSyncPoll();
                            s.applyTimeUi(0, true);
                            s.status = s.idleStatusText();
                        }
                    }
                });
            } catch (e) {}
        }, 1000);
    },

    syncFromAudioService(doneCb) {
        var s = this;
        function fin(act) { if (typeof doneCb === 'function') doneCb(Boolean(act)); }
        if (this._destroyed || !this._segs || this._segs.length === 0) { fin(false); return; }
        if (this._stepTmr || this._healing) { fin(true); return; }
        try {
            audio.getPlayState({
                success: function (d) {
                    if (s._destroyed || !s._segs || s._segs.length === 0) return;
                    var st = d ? d.state : '';
                    if (st === 'play' || st === 'pause') {
                        var dSrc = (d && d.src) ? d.src : '';
                        var m = dSrc ? s.matchTrackBySrc(dSrc) : null;
                        if (dSrc.length > 0 && !m) {
                            if (s._play || s._paused) {
                                s._play = false;
                                s._paused = false;
                                s._activeSrc = '';
                                s.btnTxt = '播放';
                                s.stopSyncPoll();
                                s.status = s.idleStatusText();
                            }
                            fin(false);
                            return;
                        }
                        if (st === 'play' && s._resumingUri) s.cancelPendingPlay();
                        if (st === 'pause' && s._resumingUri) { fin(true); return; }
                        var changed = false;
                        if (m) {
                            changed = s._idx !== m.idx || s._segI !== m.segI;
                            s._idx = m.idx;
                            s._segI = m.segI;
                        }
                        if (typeof d.volume === 'number' && !isNaN(d.volume) && d.volume >= 0 && d.volume <= 1) {
                            s.vol = Math.max(0, Math.min(100, Math.round(d.volume * 100)));
                            s.volTxt = '音量 ' + s.vol + '%';
                        }
                        var curSegs = s._segs[s._idx];
                        if (typeof d.loop === 'boolean' && (!curSegs || curSegs.length <= 1)) {
                            s.isLoop = d.loop;
                            s.mLoop = s.isLoop ? '单曲循环' : '列表循环';
                        }
                        s.title = s._titles[s._idx];
                        s.artist = s._artists[s._idx];
                        if (changed) s._dur = 0;
                        var ad = 0;
                        try { ad = audio.duration; } catch (eD) {}
                        if (typeof ad === 'number' && !isNaN(ad) && ad > 0) s._dur = ad;
                        else if (s._keys[s._idx] === 'usr_0') s._dur = 208;
                        if (changed || !s.list || s.list.length === 0) s.buildListView();
                        if (changed || s._lrcKeyLoaded !== s._keys[s._idx]) s.loadLrc(s._keys[s._idx]);
                        s._activeSrc = dSrc || (s._segs[s._idx] ? s._segs[s._idx][s._segI] : '');
                        s._play = st === 'play';
                        s._paused = st === 'pause';
                        s.btnTxt = s._play ? '暂停' : '播放';
                        s.status = s._play ? '正在播放' : '已暂停';
                        var ct = (typeof d.currentTime === 'number' && !isNaN(d.currentTime) && d.currentTime >= 0) ? d.currentTime : 0;
                        s.applyTimeUi(ct, true);
                        if (s._play) s.startSyncPoll();
                        else s.stopSyncPoll();
                        fin(true);
                    } else {
                        if (s._play || s._paused) {
                            s._play = false;
                            s._paused = false;
                            s._activeSrc = '';
                            s.btnTxt = '播放';
                            s.stopSyncPoll();
                            s.applyTimeUi(0, true);
                            s.status = s.idleStatusText();
                        }
                        fin(false);
                    }
                },
                fail: function () { fin(false); }
            });
        } catch (e) { fin(false); }
    },

    bindAudio() {
        var s = this;
        audio.onplay = function () {
            if (s._destroyed) return;
            s._play = true;
            s._paused = false;
            s.btnTxt = '暂停';
            s.status = '正在播放';
            if (!s._activeSrc && s._segs && s._segs[s._idx]) s._activeSrc = s._segs[s._idx][s._segI] || '';
            s._lastTickTs = Date.now();
            s.startSyncPoll();
        };
        audio.onpause = function () {
            if (s._destroyed) return;
            if (s._resumingUri || s._stepTmr || s._healing) return;
            s.cancelPendingPlay();
            s._play = false;
            s._paused = true;
            s.btnTxt = '播放';
            s.status = '已暂停';
            s.stopSyncPoll();
            var ct = -1;
            try { ct = audio.currentTime; } catch (eC) {}
            if (typeof ct === 'number' && !isNaN(ct) && ct >= 0) s.applyTimeUi(ct, true);
        };
        audio.onstop = function () {
            if (s._destroyed) return;
            if (Date.now() < s._ignoreStopUntil) return;
            if (s._resumingUri || s._stepTmr || s._healing) return;
            s.cancelPendingPlay();
            s._play = false;
            s._paused = false;
            s._activeSrc = '';
            s.btnTxt = '播放';
            s.stopSyncPoll();
            s.applyTimeUi(0, true);
            s.status = s.idleStatusText();
        };
        audio.onended = function () {
            if (s._destroyed || !s._segs) return;
            s.cancelPendingPlay();
            s.stopSyncPoll();
            s._play = false;
            s._paused = false;
            s.btnTxt = '播放';
            var segs = s._segs[s._idx];
            if (segs && s._segI + 1 < segs.length) {
                s.playSeg(s._segI + 1, true, true, false);
                return;
            }
            if (s.isLoop && s._segs.length > 0) s.playSeg(0, true, true, false);
            else if (s._segs.length > 1) s.next();
            else s.playSeg(0, false, true, false);
        };
        audio.ontimeupdate = function () {
            if (s._destroyed || !s._segs) return;
            s._lastTickTs = Date.now();
            var ad = 0;
            try { ad = audio.duration; } catch (eD) {}
            var segs = s._segs[s._idx];
            var isMulti = Boolean(segs && segs.length > 1);
            var off = (isMulti && s._segOff && s._segOff[s._segI]) ? s._segOff[s._segI] : 0;
            if (typeof ad === 'number' && !isNaN(ad) && ad > 0) {
                if (isMulti) {
                    if (off + ad > s._dur) s._dur = off + ad;
                } else if (s._dur <= 0) {
                    s._dur = ad;
                }
            }
            var ct = 0;
            try { ct = audio.currentTime; } catch (eC) {}
            s.applyTimeUi(ct, false);
        };
        audio.onerror = function () {
            if (s._destroyed) return;
            if (s._stepTmr || s._healing) return;
            s._lastErr = true;
            s._play = false;
            s.stopSyncPoll();
            if (s._resumingUri) {
                s._paused = true;
                return;
            }
            s._paused = false;
            s.btnTxt = '播放';
            s.status = s._srcReadOk ? '报错/src有' : '报错/src空';
        };
    },

    startPlaybackDiag(uri, isResume, forceStop, healed) {
        if (this._destroyed) return;
        this.cancelPendingPlay();
        var seq = this._playSeq;
        var s = this;
        if (isResume === true) {
            this._resumingUri = uri;
            this._lastErr = false;
            var rb0 = '';
            try { rb0 = audio.src; } catch (eR) {}
            this._srcReadOk = Boolean(rb0 && rb0.length > 0);
            try {
                audio.play();
            } catch (e2) {
                this.startPlaybackDiag(uri, false, true, false);
                return;
            }
            this._diagTmr = setTimeout(function () {
                s._diagTmr = null;
                if (s._destroyed || s._playSeq !== seq) return;
                s._resumingUri = '';
                try {
                    audio.getPlayState({
                        success: function (d) {
                            if (s._destroyed || s._playSeq !== seq) return;
                            if (d && d.state === 'play') {
                                s._play = true;
                                s._paused = false;
                                s.btnTxt = '暂停';
                                s.status = '正在播放';
                                if (d.src) s._activeSrc = d.src;
                                if (typeof d.currentTime === 'number' && !isNaN(d.currentTime) && d.currentTime >= 0) s.applyTimeUi(d.currentTime, false);
                                s.startSyncPoll();
                                return;
                            }
                            s.startPlaybackDiag(uri, false, true, false);
                        },
                        fail: function () {
                            if (!s._destroyed && s._playSeq === seq) s.startPlaybackDiag(uri, false, true, false);
                        }
                    });
                } catch (e3) {
                    if (!s._destroyed && s._playSeq === seq) s.startPlaybackDiag(uri, false, true, false);
                }
            }, 450);
            return;
        }
        var needStop = Boolean(forceStop || this._play || this._paused);
        function doFreshPlay() {
            if (s._destroyed || s._playSeq !== seq) return;
            s._lastErr = false;
            s._srcReadOk = false;
            s._lastTickTs = 0;
            var rb = '';
            try {
                audio.src = uri;
                rb = audio.src;
            } catch (e) {
                s.status = '设src异常';
                return;
            }
            s._srcReadOk = Boolean(rb && rb.length > 0);
            s._activeSrc = uri;
            s.applyTimeUi(0, true);
            s.syncNativeLoop();
            try {
                audio.play();
            } catch (e2) {
                s.status = s._srcReadOk ? '播异常/有' : '播异常/空';
                return;
            }
            s._diagTmr = setTimeout(function () {
                s._diagTmr = null;
                if (s._destroyed || s._playSeq !== seq) return;
                try {
                    audio.getPlayState({
                        success: function (d) {
                            if (s._destroyed || s._playSeq !== seq) return;
                            var st = d ? d.state : '';
                            if (st === 'play') {
                                s._play = true;
                                s._paused = false;
                                s.btnTxt = '暂停';
                                s.status = '正在播放';
                                if (d.src) s._activeSrc = d.src;
                                if (typeof d.currentTime === 'number' && !isNaN(d.currentTime) && d.currentTime >= 0) s.applyTimeUi(d.currentTime, false);
                                s.startSyncPoll();
                            } else if (!healed) {
                                s.cancelPendingPlay();
                                s._healing = true;
                                var hSeq = s._playSeq;
                                s._ignoreStopUntil = Date.now() + 800;
                                try { audio.stop(); } catch (eH) {}
                                s._play = false;
                                s._paused = false;
                                s._activeSrc = '';
                                s.stopSyncPoll();
                                s.status = '自愈重试...';
                                s.syncCurPlaylist(function () {
                                    if (s._destroyed || s._playSeq !== hSeq) {
                                        if (s._playSeq === hSeq) s._healing = false;
                                        return;
                                    }
                                    s._stepTmr = setTimeout(function () {
                                        s._stepTmr = null;
                                        s._healing = false;
                                        if (s._destroyed || s._playSeq !== hSeq) return;
                                        s.startPlaybackDiag(uri, false, false, true);
                                    }, 200);
                                });
                                return;
                            } else {
                                s._play = false;
                                s._paused = st === 'pause';
                                s.btnTxt = '播放';
                                s.status = (s._lastErr ? '错/' : '') + '态:' + (st || '无') + (s._srcReadOk ? '/有' : '/空');
                            }
                        },
                        fail: function (data, code) {
                            if (s._destroyed || s._playSeq !== seq) return;
                            var c = (code !== undefined) ? code : data;
                            s.status = '受限:' + c + (s._srcReadOk ? '/有' : '/空');
                        }
                    });
                } catch (e3) {
                    if (s._destroyed || s._playSeq !== seq) return;
                    s.status = s._srcReadOk ? '查态异常/有' : '查态异常/空';
                }
            }, 350);
        }
        if (needStop) {
            this._ignoreStopUntil = Date.now() + 600;
            try { audio.stop(); } catch (e0) {}
            this._play = false;
            this._paused = false;
            this._stepTmr = setTimeout(function () {
                s._stepTmr = null;
                doFreshPlay();
            }, 150);
        } else {
            doFreshPlay();
        }
    },

    initFs(fromM, forceReload) {
        if (this._destroyed || this._copying) return;
        this._copying = true;
        this._copyErr = '';
        var s = this;
        file.mkdir({
            uri: DIR,
            recursive: true,
            complete: function () {
                if (s._destroyed || !s._keys) { s._copying = false; return; }
                function startCopy() {
                    if (s._destroyed) { s._copying = false; return; }
                    s.status = '复制音频中...';
                    if (s._cpTmr) { clearTimeout(s._cpTmr); s._cpTmr = null; }
                    var settled = false;
                    s._cpTmr = setTimeout(function () {
                        if (settled || s._destroyed) return;
                        settled = true;
                        s._cpTmr = null;
                        s._copying = false;
                        s._copyErr = '复制超时';
                        s.status = '复制超时';
                    }, 15000);
                    file.copy({
                        srcUri: RAW_MP3,
                        dstUri: DST_MP3,
                        success: function () {
                            if (settled || s._destroyed) return;
                            settled = true;
                            if (s._cpTmr) { clearTimeout(s._cpTmr); s._cpTmr = null; }
                            s._copying = false;
                            s._copyErr = '';
                            s._justCopied = true;
                            s.scan(fromM, forceReload);
                        },
                        fail: function (data, code) {
                            if (settled || s._destroyed) return;
                            settled = true;
                            if (s._cpTmr) { clearTimeout(s._cpTmr); s._cpTmr = null; }
                            var c = (code !== undefined) ? code : data;
                            s._copying = false;
                            s._copyErr = '复制败:' + c;
                            s.status = s._copyErr;
                        }
                    });
                }
                file.get({
                    uri: DST_MP3,
                    success: function (info) {
                        if (s._destroyed) { s._copying = false; return; }
                        if (info && info.length > 10000) {
                            s._copying = false;
                            s._justCopied = false;
                            s._copyErr = '';
                            s.scan(fromM, forceReload);
                        } else {
                            file.delete({ uri: DST_MP3, complete: startCopy });
                        }
                    },
                    fail: function () { startCopy(); }
                });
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
                    if (it && it.uri && it.type !== 'dir' && isAudio(it.uri)) {
                        var u = it.uri;
                        if (u.indexOf('internal://') !== 0) {
                            var sl0 = u.lastIndexOf('/');
                            var baseFn = sl0 >= 0 ? u.substring(sl0 + 1) : u;
                            u = DIR + '/' + baseFn;
                        }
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
                            var builtin = null;
                            for (var bi = 0; bi < BUILTIN_LIST.length; bi++) {
                                if (BUILTIN_LIST[bi].k === meta.key) { builtin = BUILTIN_LIST[bi]; break; }
                            }
                            if (builtin) {
                                s._artists.push(builtin.a);
                                s._titles.push(builtin.t);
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
        if (typeof this._idx !== "number" || isNaN(this._idx) || this._idx < 0 || this._idx >= n) {
            this._idx = 0;
        }
        this.mList = '共 ' + n + ' 首';
        this.mScan = this._isBuiltin ? '当前随包内置曲库' : (fromM ? ('已扫描 ' + n + ' 首本地音频') : '扫描沙箱目录');
        this.buildListView();
        this.ensurePlaylistAndSync(forceReload);
    },

    ensurePlaylistAndSync(forceReload) {
        var s = this;
        var needReset = Boolean(this._justCopied);
        this._justCopied = false;
        this._initSeq = (this._initSeq || 0) + 1;
        var myInit = this._initSeq;
        this._initBusy = true;
        function runNormalSync() {
            if (s._destroyed || s._initSeq !== myInit) return;
            s.syncFromAudioService(function (isActive) {
                if (s._destroyed || s._initSeq !== myInit) return;
                if (isActive === true) {
                    s._initBusy = false;
                    return;
                }
                s.syncCurPlaylist(function () {
                    if (s._destroyed || s._initSeq !== myInit) return;
                    s._initBusy = false;
                    if (forceReload || !s._play) s.load(s._idx, false);
                });
            });
        }
        function runFreshReset() {
            function writeAndLoad() {
                if (s._destroyed || s._initSeq !== myInit) return;
                s.syncCurPlaylist(function () {
                    if (s._destroyed || s._initSeq !== myInit) return;
                    s._initBusy = false;
                    s.load(s._idx, false);
                });
            }
            try {
                audio.getPlayState({
                    success: function (d) {
                        if (s._destroyed || s._initSeq !== myInit) return;
                        var st = d ? d.state : '';
                        var isZombie = Boolean(st === 'pause' || (st === 'play' && d && d.src && s.matchTrackBySrc(d.src)));
                        if (isZombie) {
                            s.cancelPendingPlay();
                            var initSeq = s._playSeq;
                            s._ignoreStopUntil = Date.now() + 800;
                            try { audio.stop(); } catch (e0) {}
                            s._play = false;
                            s._paused = false;
                            s._activeSrc = '';
                            s.stopSyncPoll();
                            s._stepTmr = setTimeout(function () {
                                s._stepTmr = null;
                                if (s._destroyed || s._initSeq !== myInit || s._playSeq !== initSeq) {
                                    if (s._initSeq === myInit) s._initBusy = false;
                                    return;
                                }
                                writeAndLoad();
                            }, 150);
                        } else {
                            writeAndLoad();
                        }
                    },
                    fail: function () { writeAndLoad(); }
                });
            } catch (e) { writeAndLoad(); }
        }
        if (needReset) {
            runFreshReset();
        } else {
            file.get({
                uri: CUR_PL_URI,
                success: function (info) {
                    if (s._destroyed || s._initSeq !== myInit) return;
                    if (info && info.length > 0) runNormalSync();
                    else runFreshReset();
                },
                fail: function () {
                    if (s._destroyed || s._initSeq !== myInit) return;
                    runFreshReset();
                }
            });
        }
    },

    buildListView() {
        var arr = [];
        var n = this._titles ? this._titles.length : 0;
        for (var i = 0; i < n; i++) {
            arr.push({
                n: (i === this._idx ? '> ' : (i + 1) + '. ') + this._titles[i],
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
        this._lrcKeyLoaded = '';
        this.lrcMini = '暂无同步歌词';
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
            var isMulti = Boolean(segs && segs.length > 1);
            if (isMulti) {
                var estDur = this._lrcT[cnt - 1] + 1.5;
                if (estDur > this._dur) this._dur = estDur;
            } else if (singleSegId !== undefined && singleSegId >= 0 && this._segOff[singleSegId] !== undefined) {
                this._lrcOff = this._segOff[singleSegId];
            }
            var curOff = isMulti ? (this._segOff[this._segI] || 0) : 0;
            var rawCt = 0;
            if (this._play || this._paused) {
                try { rawCt = audio.currentTime; } catch (eT) {}
            }
            var useCt = (typeof rawCt === 'number' && !isNaN(rawCt) && rawCt > 0) ? rawCt : (this._curAudioSec || 0);
            this.syncLrc(curOff + (this._lrcOff || 0) + useCt, true);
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
        this._lrcKeyLoaded = key || '';
        if (!key) return;
        var bMeta = parseSegMeta(key);
        if (BUILTIN_LRC[bMeta.key]) this.applyParsedLrc(BUILTIN_LRC[bMeta.key], bMeta.seg);
        if (this._isBuiltin) return;
        var s = this;
        var expected = key;
        file.readText({
            uri: DIR + '/' + key + '.lrc',
            success: function (res) {
                if (s._destroyed || !s._keys || s._keys[s._idx] !== expected) return;
                var txt = (res && res.text) ? res.text : '';
                if (txt && txt.indexOf('[') >= 0) {
                    s.clearLrc();
                    s._lrcKeyLoaded = expected;
                    s.applyParsedLrc(txt);
                }
            },
            fail: function () {}
        });
    },

    syncCurPlaylist(doneCb) {
        var s = this;
        function fin() { if (typeof doneCb === 'function') doneCb(); }
        if (this._destroyed) { fin(); return; }
        this._plErr = '';
        var n = this._segs ? this._segs.length : 0;
        if (n === 0) { fin(); return; }
        var lines = '';
        var defDur = 180;
        for (var i = 0; i < n; i++) {
            var segs = this._segs[i];
            if (!segs || segs.length === 0) continue;
            var t = safeCsv(this._titles[i], 30);
            var a = safeCsv(this._artists[i], 18);
            var dur = (this._keys[i] === 'usr_0') ? 208 : ((i === this._idx && this._dur > 1) ? Math.floor(this._dur) : defDur);
            for (var j = 0; j < segs.length; j++) {
                var u = segs[j];
                if (!u || u.indexOf('internal://') !== 0 || !isMp3(u)) continue;
                var sl = u.lastIndexOf('/');
                var fn = sl >= 0 ? u.substring(sl + 1) : u;
                if (this.isMediaCenter) {
                    lines += fn + ',1,0,' + dur + ',' + t + ',' + a + ';';
                } else {
                    lines += fn + ',1,0,' + dur + ';';
                }
            }
        }
        if (!lines) { fin(); return; }
        this._plFlip = !this._plFlip;
        var plName = this._plFlip ? 'playlist_a' : 'playlist_b';
        file.writeText({
            uri: 'internal://app/' + plName,
            text: lines,
            append: false,
            success: function () {
                if (s._destroyed) return;
                file.writeText({
                    uri: CUR_PL_URI,
                    text: plName,
                    append: false,
                    success: function () { fin(); },
                    fail: function (d, c) {
                        s._plErr = '写单败:' + ((c !== undefined) ? c : d);
                        fin();
                    }
                });
            },
            fail: function (d, c) {
                s._plErr = '写单败:' + ((c !== undefined) ? c : d);
                fin();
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
            this.lrcMini = ss[f];
        }
    },

    playSeg(segIdx, auto, fromEnded, forceStop) {
        if (this._destroyed || !this._segs) return;
        var segs = this._segs[this._idx];
        if (!segs || segIdx < 0 || segIdx >= segs.length) return;
        this._segI = segIdx;
        if (auto === true) {
            this.startPlaybackDiag(segs[segIdx], false, Boolean(forceStop), false);
        } else if (auto === false) {
            this._play = false;
            this._paused = false;
            this._activeSrc = '';
            this.stopSyncPoll();
            this.btnTxt = '播放';
            if (this.status === '正在播放' || this.status === '已暂停') this.status = this.idleStatusText();
        }
        var isMulti = segs.length > 1;
        var off = (isMulti && this._segOff && this._segOff[segIdx]) ? this._segOff[segIdx] : 0;
        var s = this;
        if (this._uiTmr) clearTimeout(this._uiTmr);
        this._uiTmr = setTimeout(function () {
            s._uiTmr = null;
            if (s._destroyed) return;
            if (s._dur > 0) {
                var pct = (off / s._dur) * 100;
                if (pct > 100) pct = 100;
                s.setProg(pct);
            } else {
                s.setProg(0);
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
        this.cancelPendingPlay();
        var wasActive = Boolean(this._play || this._paused);
        this._play = false;
        this._paused = false;
        this._activeSrc = '';
        this.stopSyncPoll();
        var safeIdx = (typeof idx === 'number' && !isNaN(idx)) ? idx : 0;
        this._idx = ((safeIdx % n) + n) % n;
        this._segI = 0;
        if (!auto && wasActive) {
            this._ignoreStopUntil = Date.now() + 600;
            try { audio.stop(); } catch (e0) {}
        }
        this._dur = 0;
        if (this._keys[this._idx] === 'usr_0') this._dur = 208;
        this._lastSec = -1;
        this._lastDur = -1;
        this.setProg(0);
        this._curAudioSec = 0;
        this.title = this._titles[this._idx];
        this.artist = this._artists[this._idx];
        this.status = this.idleStatusText();
        this.buildListView();
        this.loadLrc(this._keys[this._idx]);
        this.syncNativeLoop();
        this.playSeg(0, auto, false, wasActive);
    },

    toggle() {
        if (this._copying) { this.status = '正在复制...'; return; }
        if (this._initBusy) { this.status = '初始化中...'; return; }
        if (this._copyErr) { this.status = this._copyErr; return; }
        if (!this._segs || this._segs.length === 0) { this.initFs(false, true); return; }
        if (this._play) {
            this.cancelPendingPlay();
            var pSeq = this._playSeq;
            var s = this;
            try { audio.pause(); } catch (e) {}
            this._lastTickTs = 0;
            this._diagTmr = setTimeout(function () {
                s._diagTmr = null;
                if (s._destroyed || s._playSeq !== pSeq) return;
                s.syncFromAudioService(null);
            }, 250);
        } else {
            if (this._resumingUri || this._stepTmr || this._healing) return;
            var segs = this._segs[this._idx];
            var uri = (segs && segs[this._segI]) ? segs[this._segI] : DST_MP3;
            var hasSrc = false;
            try { hasSrc = Boolean(audio.src); } catch (e) {}
            var isResume = Boolean(this._paused && (hasSrc || (this._activeSrc && this._activeSrc.length > 0)));
            this.startPlaybackDiag(uri, isResume, false, false);
        }
    },

    prev() { if (this._copying || this._initBusy || this._healing) return; if (this._segs && this._segs.length > 0) this.load(this._idx - 1, true); },
    next() { if (this._copying || this._initBusy || this._healing) return; if (this._segs && this._segs.length > 0) this.load(this._idx + 1, true); },

    pick(i) {
        if (this._copying || this._initBusy || this._healing) return;
        this.load(i, true);
        this.goPlay();
    },

    goPlay() { this.view = 0; this.applyCrownFocus(); },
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
        this.syncNativeLoop();
    },

    onSliceSw(e) {
        this.isSlice = Boolean(e && e.checked);
        this.mSlice = this.isSlice ? '已开启锚点' : '单文件顺播';
        this.cancelPendingPlay();
        this._ignoreStopUntil = Date.now() + 600;
        try { audio.stop(); } catch (err) {}
        this._play = false;
        this._paused = false;
        this._activeSrc = '';
        this.stopSyncPoll();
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