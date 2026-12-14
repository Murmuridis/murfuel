import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import 'api.dart';

/// Внешняя навигация к заправке: Waze, Google Maps или любой навигатор.
class Nav {
  static Future<bool> _try(List<Uri> uris) async {
    for (final u in uris) {
      try {
        if (await launchUrl(u, mode: LaunchMode.externalApplication)) {
          return true;
        }
      } catch (_) {}
    }
    return false;
  }

  static Future<void> waze(BuildContext context, Station s) async {
    final ll = '${s.lat},${s.lng}';
    final ok = await _try([
      Uri.parse('waze://?ll=$ll&navigate=yes'),
      Uri.parse('https://waze.com/ul?ll=$ll&navigate=yes'),
    ]);
    if (!ok && context.mounted) _fail(context, 'Waze');
  }

  static Future<void> google(BuildContext context, Station s) async {
    final ll = '${s.lat},${s.lng}';
    final ok = await _try([
      Uri.parse('google.navigation:q=$ll&mode=d'),
      Uri.parse(
          'https://www.google.com/maps/dir/?api=1&destination=$ll&travelmode=driving'),
    ]);
    if (!ok && context.mounted) _fail(context, 'Google Maps');
  }

  /// Системный выбор приложения (OsmAnd, Яндекс, HERE…).
  static Future<void> other(BuildContext context, Station s) async {
    final label = Uri.encodeComponent(s.name);
    final ok = await _try([
      Uri.parse('geo:${s.lat},${s.lng}?q=${s.lat},${s.lng}($label)'),
    ]);
    if (!ok && context.mounted) _fail(context, 'навигатор');
  }

  static Future<void> byPref(BuildContext context, Station s, String pref) {
    switch (pref) {
      case 'waze':
        return waze(context, s);
      case 'google':
        return google(context, s);
      default:
        return other(context, s);
    }
  }

  static void _fail(BuildContext context, String app) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('Не удалось открыть $app')),
    );
  }
}
