import 'dart:convert';

import 'package:http/http.dart' as http;

const kApiBase = 'https://murfuel.pages.dev';
const kUserAgent = 'MurFuel-Android/1.0';

const kFlags = {'NL': '🇳🇱', 'BE': '🇧🇪', 'DE': '🇩🇪', 'FR': '🇫🇷'};
const kCountryNames = {
  'NL': 'Нидерланды',
  'BE': 'Бельгия',
  'DE': 'Германия',
  'FR': 'Франция',
};
const kFuelNames = {'e10': '95 E10', 'e5': '95 E5 (Super)'};
const kSourceNames = {
  'prix-carburants': 'prix-carburants.gouv.fr',
  'tankerkoenig': 'Tankerkönig (MTS-K)',
  'anwb': 'карта ANWB',
  'osm': 'OpenStreetMap',
};

double? _d(dynamic v) {
  if (v == null) return null;
  if (v is num) return v.toDouble();
  return double.tryParse(v.toString());
}

class Station {
  Station({
    required this.id,
    required this.c,
    required this.name,
    required this.brand,
    required this.addr,
    required this.lat,
    required this.lng,
    required this.price,
    required this.fuel,
    required this.exact,
    required this.src,
    required this.upd,
    required this.dist,
    required this.open,
  });

  final String id;
  final String c;
  final String name;
  final String brand;
  final String addr;
  final double lat;
  final double lng;
  final double? price;
  final String fuel;
  final bool exact;
  final String src;
  final DateTime? upd;
  final double dist;
  final bool? open;

  factory Station.fromJson(Map<String, dynamic> j) => Station(
        id: (j['id'] ?? '').toString(),
        c: (j['c'] ?? '').toString(),
        name: (j['name'] ?? 'Заправка').toString(),
        brand: (j['brand'] ?? '').toString(),
        addr: (j['addr'] ?? '').toString(),
        lat: _d(j['lat']) ?? 0,
        lng: _d(j['lng']) ?? 0,
        price: _d(j['price']),
        fuel: (j['fuel'] ?? 'e10').toString(),
        exact: j['exact'] == true,
        src: (j['src'] ?? '').toString(),
        upd: j['upd'] == null ? null : DateTime.tryParse(j['upd'].toString()),
        dist: _d(j['dist']) ?? 0,
        open: j['open'] is bool ? j['open'] as bool : null,
      );

  String get flag => kFlags[c] ?? '';
}

class SourceStatus {
  SourceStatus(this.name, this.ok, this.n, this.error);
  final String name;
  final bool ok;
  final int n;
  final String? error;
}

class StationsResult {
  StationsResult(this.stations, this.countries, this.sources, this.ts);
  final List<Station> stations;
  final List<String> countries;
  final List<SourceStatus> sources;
  final DateTime? ts;
}

class CountryRef {
  CountryRef({this.price, this.date, this.label, this.cheapest = const []});
  final double? price;
  final String? date;
  final String? label;
  final List<Station> cheapest;
}

class Refs {
  Refs(this.byCountry);
  final Map<String, CountryRef> byCountry;
}

class Api {
  static Future<Map<String, dynamic>> _get(String path) async {
    final r = await http
        .get(Uri.parse('$kApiBase$path'), headers: {'User-Agent': kUserAgent})
        .timeout(const Duration(seconds: 40));
    if (r.statusCode != 200) throw 'сервер ответил ${r.statusCode}';
    return jsonDecode(utf8.decode(r.bodyBytes)) as Map<String, dynamic>;
  }

  static Future<StationsResult> stations(
      double lat, double lng, int r, String fuel) async {
    final j = await _get('/api/stations?lat=${lat.toStringAsFixed(5)}'
        '&lng=${lng.toStringAsFixed(5)}&r=$r&fuel=$fuel');
    final list = (j['stations'] as List? ?? [])
        .map((e) => Station.fromJson(e as Map<String, dynamic>))
        .toList();
    final src = <SourceStatus>[];
    final sm = j['sources'] as Map<String, dynamic>? ?? {};
    sm.forEach((k, v) {
      final m = v as Map<String, dynamic>;
      src.add(SourceStatus(k, m['ok'] == true, (m['n'] as num?)?.toInt() ?? 0,
          m['error']?.toString()));
    });
    return StationsResult(
      list,
      (j['countries'] as List? ?? []).map((e) => e.toString()).toList(),
      src,
      DateTime.tryParse((j['ts'] ?? '').toString()),
    );
  }

  static Future<Refs> refs(String fuel) async {
    final j = await _get('/api/refs?fuel=$fuel');
    final out = <String, CountryRef>{};
    for (final c in ['NL', 'BE', 'FR']) {
      final m = j[c];
      if (m is! Map<String, dynamic> || m['error'] != null) continue;
      out[c] = CountryRef(
        price: _d(m['price']),
        date: m['date']?.toString(),
        label: m['label']?.toString(),
        cheapest: (m['cheapest'] as List? ?? [])
            .map((e) => Station.fromJson(e as Map<String, dynamic>))
            .toList(),
      );
    }
    return Refs(out);
  }

  static Future<List<Place>> geocode(String q) async {
    final j = await _get('/api/geocode?q=${Uri.encodeQueryComponent(q)}');
    return (j['results'] as List? ?? []).map((e) {
      final m = e as Map<String, dynamic>;
      return Place(_d(m['lat']) ?? 0, _d(m['lng']) ?? 0,
          (m['name'] ?? '').toString());
    }).toList();
  }
}

class Place {
  Place(this.lat, this.lng, this.name, {this.gps = false});
  final double lat;
  final double lng;
  final String name;
  final bool gps;

  String get shortName => name.split(',').first;
}

String fmtPrice(double? p) =>
    p == null ? '—' : p.toStringAsFixed(3).replaceAll('.', ',');

String fmtKm(double d) => d < 1
    ? '${(d * 1000).round()} м'
    : '${d.toStringAsFixed(1).replaceAll('.', ',')} км';

String ago(DateTime? t) {
  if (t == null) return '';
  final m = DateTime.now().difference(t).inMinutes;
  if (m < 1) return 'только что';
  if (m < 60) return '$m мин назад';
  final h = (m / 60).round();
  if (h < 24) return '$h ч назад';
  return '${(h / 24).round()} дн назад';
}
