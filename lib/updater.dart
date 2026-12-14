import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:open_filex/open_filex.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';

/// Обновление приложения из релиза «latest» на GitHub (как в МурСкорости).
class UpdateService extends ChangeNotifier {
  UpdateService(this.prefs);
  final SharedPreferences prefs;

  static const _api =
      'https://api.github.com/repos/Murmuridis/murfuel/releases/tags/latest';

  String currentVersion = '';
  int currentBuild = 0;
  int? remoteBuild;
  DateTime? remoteDate;
  String? apkUrl;
  int? apkSize;
  bool checking = false;
  bool downloading = false;
  double progress = 0;
  String? error;

  bool get available =>
      remoteBuild != null && currentBuild > 0 && remoteBuild! > currentBuild;

  Future<void> init() async {
    try {
      final info = await PackageInfo.fromPlatform();
      currentVersion = info.version;
      currentBuild = int.tryParse(info.buildNumber) ?? 0;
    } catch (_) {}
    notifyListeners();
    final last = prefs.getInt('upd_last') ?? 0;
    if (DateTime.now().millisecondsSinceEpoch - last > 6 * 3600 * 1000) {
      unawaited(check());
    } else {
      remoteBuild = prefs.getInt('upd_build');
      notifyListeners();
    }
  }

  Future<void> check() async {
    if (checking) return;
    checking = true;
    error = null;
    notifyListeners();
    try {
      final r = await http.get(Uri.parse(_api), headers: {
        'User-Agent': kUserAgent,
        'Accept': 'application/vnd.github+json',
      }).timeout(const Duration(seconds: 20));
      if (r.statusCode == 404) throw 'релиз не найден';
      if (r.statusCode != 200) throw 'GitHub: HTTP ${r.statusCode}';
      final j = jsonDecode(utf8.decode(r.bodyBytes)) as Map<String, dynamic>;
      final m = RegExp(r'build=(\d+)').firstMatch((j['body'] ?? '').toString());
      remoteBuild = m == null ? null : int.parse(m.group(1)!);
      remoteDate = DateTime.tryParse((j['published_at'] ?? '').toString());
      apkUrl = null;
      for (final a in (j['assets'] as List? ?? [])) {
        if ((a['name'] ?? '').toString().endsWith('.apk')) {
          apkUrl = a['browser_download_url']?.toString();
          apkSize = (a['size'] as num?)?.toInt();
          break;
        }
      }
      await prefs.setInt('upd_last', DateTime.now().millisecondsSinceEpoch);
      if (remoteBuild != null) await prefs.setInt('upd_build', remoteBuild!);
    } catch (e) {
      error = e is String ? e : 'нет связи с GitHub';
    } finally {
      checking = false;
      notifyListeners();
    }
  }

  Future<void> downloadAndInstall() async {
    if (apkUrl == null || downloading) return;
    downloading = true;
    progress = 0;
    error = null;
    notifyListeners();
    final client = http.Client();
    try {
      final req = http.Request('GET', Uri.parse(apkUrl!))
        ..headers['User-Agent'] = kUserAgent;
      final resp = await client.send(req).timeout(const Duration(seconds: 30));
      if (resp.statusCode != 200) throw 'скачивание: HTTP ${resp.statusCode}';
      final total = resp.contentLength ?? apkSize ?? 0;
      final dir = await getTemporaryDirectory();
      final file = File('${dir.path}/murfuel_update.apk');
      final sink = file.openWrite();
      var got = 0;
      await for (final chunk in resp.stream) {
        sink.add(chunk);
        got += chunk.length;
        if (total > 0) {
          progress = got / total;
          notifyListeners();
        }
      }
      await sink.close();
      final res = await OpenFilex.open(file.path,
          type: 'application/vnd.android.package-archive');
      if (res.type != ResultType.done) throw 'установщик: ${res.message}';
    } catch (e) {
      error = e is String ? e : 'не удалось скачать';
    } finally {
      client.close();
      downloading = false;
      notifyListeners();
    }
  }
}

class UpdatePage extends StatelessWidget {
  const UpdatePage({super.key, required this.upd});
  final UpdateService upd;

  String _date(DateTime? d) {
    if (d == null) return '—';
    final l = d.toLocal();
    String two(int x) => x.toString().padLeft(2, '0');
    return '${two(l.day)}.${two(l.month)}.${l.year} ${two(l.hour)}:${two(l.minute)}';
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Обновление'), actions: [
        IconButton(onPressed: upd.check, icon: const Icon(Icons.refresh)),
      ]),
      body: ListenableBuilder(
        listenable: upd,
        builder: (context, _) => ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Text('Установлена версия ${upd.currentVersion} (сборка ${upd.currentBuild})',
                style: const TextStyle(fontSize: 16)),
            const SizedBox(height: 6),
            Text(upd.remoteBuild == null
                ? 'На GitHub: нет данных'
                : 'На GitHub: сборка ${upd.remoteBuild} от ${_date(upd.remoteDate)}'),
            const SizedBox(height: 20),
            if (upd.checking) const LinearProgressIndicator(),
            if (!upd.checking && upd.available && !upd.downloading)
              FilledButton.icon(
                onPressed: upd.downloadAndInstall,
                icon: const Icon(Icons.system_update),
                label: const Text('Скачать и установить'),
              ),
            if (!upd.checking && !upd.available && upd.remoteBuild != null)
              const Row(children: [
                Icon(Icons.check_circle, color: Color(0xFF128A4A)),
                SizedBox(width: 10),
                Text('Установлена последняя версия'),
              ]),
            if (upd.downloading) ...[
              LinearProgressIndicator(value: upd.progress > 0 ? upd.progress : null),
              const SizedBox(height: 8),
              Text('Скачиваю… ${(upd.progress * 100).round()}%'),
            ],
            if (upd.error != null)
              Padding(
                padding: const EdgeInsets.only(top: 12),
                child: Text(upd.error!, style: const TextStyle(color: Color(0xFFC2412D))),
              ),
          ],
        ),
      ),
    );
  }
}
