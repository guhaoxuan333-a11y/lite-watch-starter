import file from '@system.file';

// =========================================================================
// 手机传输预留接口模块（暂不引入 Wear Engine SDK，确保无权限也能直接编译）
// 后续接入华为 Wear Engine 时，只需在此文件顶部引入 wearengine.js，
// 并在 startListening / stopListening 中挂载 P2pClient.registerReceiver 即可。
// =========================================================================
var MUSIC_DIR = 'internal://app/music';
var PEER_PKG_NAME = 'com.example.m3music.phone'; // TODO: 替换为手机端真实包名
var PEER_FINGERPRINT = ''; // TODO: 替换为手机端 SHA256 签名指纹（不带冒号）

var _listening = false;
var _cbs = null;

function isSupportedTransferFile(name) {
    if (!name || name.length < 5) return false;
    var ext = name.substring(name.length - 4).toLowerCase();
    return ext === '.mp3' || ext === '.wav' || ext === '.aac' || ext === '.m4a' || ext === '.lrc';
}

function notifyStatus(msg) {
    if (_cbs && _cbs.onStatus) _cbs.onStatus(msg, _listening);
}

export default {
    config: {
        peerPkgName: PEER_PKG_NAME,
        peerFingerPrint: PEER_FINGERPRINT,
        targetDir: MUSIC_DIR
    },

    init(callbacks) {
        _cbs = callbacks || null;
        _listening = false;
        notifyStatus('待接入 Wear Engine');
    },

    isListening() {
        return _listening;
    },

    startListening() {
        if (_listening) return;
        _listening = true;
        notifyStatus('监听中（预留接口）');
    },

    stopListening() {
        if (!_listening) return;
        _listening = false;
        notifyStatus('已停止监听');
    },

    handleIncomingFile(srcUri, fileName) {
        var name = fileName;
        if (!name && srcUri) {
            var sl = srcUri.lastIndexOf('/');
            name = sl >= 0 ? srcUri.substring(sl + 1) : srcUri;
        }
        if (!isSupportedTransferFile(name)) {
            if (_cbs && _cbs.onError) _cbs.onError('不支持的文件格式');
            return;
        }
        var dstUri = MUSIC_DIR + '/' + name;
        file.mkdir({
            uri: MUSIC_DIR,
            recursive: true,
            complete: function () {
                file.delete({
                    uri: dstUri,
                    complete: function () {
                        file.move({
                            srcUri: srcUri,
                            dstUri: dstUri,
                            success: function () {
                                if (_cbs && _cbs.onFileReceived) _cbs.onFileReceived(dstUri, name);
                            },
                            fail: function () {
                                if (_cbs && _cbs.onError) _cbs.onError('文件归档失败');
                            }
                        });
                    }
                });
            }
        });
    },

    destroy() {
        this.stopListening();
        _cbs = null;
    }
};