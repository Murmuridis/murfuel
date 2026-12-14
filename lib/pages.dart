import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:url_launcher/url_launcher.dart';

import 'api.dart';
import 'nav.dart';
import 'state.dart';
import 'updater.dart';

const kGreen = Color(0xFF0F3D2E);
const kAmber = Color(0xFFF2A900);
const kGood = Color(0xFF128A4A);
const kMid = Color(0xFFC98A00);
const kBad = Color(0xFFC2412D);
const kApprox = Color(0xFF6B5BD6);

Color tierColor(BuildContext context, int t) => switch (t) {
      0 => kGood,
      1 => kMid,
      2 => kBad,
      _ => Theme.of(context).hintColor,
    };

// ---------------- общие элементы ----------------

class ControlsBar extends StatelessWidget {
  const ControlsBar({super.key, required this.st});
  final AppState st;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(14, 10, 14, 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SegmentedButton<String>(
            showSelectedIcon: false,
            segments: const [
              ButtonSegment(value: '95', label: Text('95 любой')),
              ButtonSegment(value: 'e10', label: Text('95 E10')),
              ButtonSegment(value: 'e5', label: Text('95 E5')),
            ],
            selected: {st.fuel},
            onSelectionChanged: (s) => st.setFuel(s.first),
          ),
          const SizedBox(height: 8),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                for (final r in AppState.radii)
                  Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: ChoiceChip(
                      label: Text('$r км'),
                      selected: st.radius == r,
                      onSelected: (_) => st.setRadius(r),
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class ApproxBadge extends StatelessWidget {
  const ApproxBadge({super.key, this.text = '≈'});
  final String text;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
        decoration: BoxDecoration(
          color: kApprox.withAlpha(36),
          borderRadius: BorderRadius.circular(6),
        ),
        child: Text(text,
            style: const TextStyle(
                color: kApprox, fontSize: 11.5, fontWeight: FontWeight.w700)),
      );
}

class StationTile extends StatelessWidget {
  const StationTile({super.key, required this.st, required this.s});
  final AppState st;
  final Station s;

  @override
  Widget build(BuildContext context) {
    final hint = Theme.of(context).hintColor;
    final sub = [
      s.addr,
      if (s.price != null) kFuelNames[s.fuel] ?? '',
      if (s.upd != null) ago(s.upd),
    ].where((x) => x.isNotEmpty).join(' · ');
    return Card(
      margin: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: () => showStationSheet(context, st, s),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          child: Row(
            children: [
              SizedBox(
                width: 74,
                child: Text(fmtPrice(s.price),
                    style: TextStyle(
                        fontSize: 21,
                        fontWeight: FontWeight.w800,
                        color: tierColor(context, st.tier(s.price)))),
              ),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(children: [
                      Flexible(
                        child: Text(s.name,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style:
                                const TextStyle(fontWeight: FontWeight.w600)),
                      ),
                      if (!s.exact && s.price != null) ...[
                        const SizedBox(width: 6),
                        const ApproxBadge(),
                      ],
                      if (s.open == false) ...[
                        const SizedBox(width: 6),
                        const Text('закрыто',
                            style: TextStyle(color: kBad, fontSize: 12)),
                      ],
                    ]),
                    Text(sub,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(color: hint, fontSize: 12.5)),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text(s.flag, style: const TextStyle(fontSize: 18)),
                  Text(fmtKm(s.dist),
                      style: TextStyle(color: hint, fontSize: 13)),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

Future<void> showStationSheet(BuildContext context, AppState st, Station s) {
  final hint = Theme.of(context).hintColor;
  final checkUrl = switch (s.c) {
    'NL' => 'https://www.anwb.nl/auto/brandstof',
    'BE' => 'https://carbu.com/belgie/',
    'DE' => 'https://www.clever-tanken.de/',
    _ => 'https://www.prix-carburants.gouv.fr/',
  };
  return showModalBottomSheet(
    context: context,
    showDragHandle: true,
    isScrollControlled: true,
    builder: (ctx) => SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('${s.flag} ${s.name}',
                style:
                    const TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
            const SizedBox(height: 2),
            Text('${s.addr} · ${fmtKm(s.dist)}',
                style: TextStyle(color: hint)),
            const SizedBox(height: 8),
            Text.rich(TextSpan(children: [
              TextSpan(
                  text: fmtPrice(s.price),
                  style: const TextStyle(
                      fontSize: 36, fontWeight: FontWeight.w800)),
              const TextSpan(text: ' €/л', style: TextStyle(fontSize: 16)),
            ])),
            Wrap(
              spacing: 8,
              runSpacing: 4,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                if (s.price != null) Text(kFuelNames[s.fuel] ?? ''),
                if (s.exact)
                  const Text('официальная цена',
                      style:
                          TextStyle(color: kGood, fontWeight: FontWeight.w700))
                else if (s.price != null)
                  const ApproxBadge(text: '≈ ориентир ANWB ±0,10–0,25 €')
                else
                  const ApproxBadge(text: 'цены нет'),
                if (s.upd != null) Text(ago(s.upd), style: TextStyle(color: hint)),
                if (s.open == false)
                  const Text('сейчас закрыто', style: TextStyle(color: kBad)),
              ],
            ),
            const SizedBox(height: 4),
            Row(children: [
              Text('Источник: ${kSourceNames[s.src] ?? s.src}',
                  style: TextStyle(color: hint, fontSize: 13)),
              if (!s.exact)
                TextButton(
                  onPressed: () => launchUrl(Uri.parse(checkUrl),
                      mode: LaunchMode.externalApplication),
                  child: const Text('проверить цену'),
                ),
            ]),
            const SizedBox(height: 12),
            FilledButton.icon(
              style: FilledButton.styleFrom(
                backgroundColor: const Color(0xFF33CCFF),
                foregroundColor: const Color(0xFF062B38),
                minimumSize: const Size.fromHeight(50),
              ),
              onPressed: () {
                Navigator.pop(ctx);
                Nav.waze(context, s);
              },
              icon: const Icon(Icons.directions_car),
              label: const Text('Ехать через Waze',
                  style: TextStyle(fontWeight: FontWeight.w700)),
            ),
            const SizedBox(height: 8),
            FilledButton.icon(
              style: FilledButton.styleFrom(
                backgroundColor: const Color(0xFF1A73E8),
                foregroundColor: Colors.white,
                minimumSize: const Size.fromHeight(50),
              ),
              onPressed: () {
                Navigator.pop(ctx);
                Nav.google(context, s);
              },
              icon: const Icon(Icons.navigation),
              label: const Text('Ехать через Google Maps',
                  style: TextStyle(fontWeight: FontWeight.w700)),
            ),
            const SizedBox(height: 8),
            Row(children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: () {
                    Navigator.pop(ctx);
                    Nav.other(context, s);
                  },
                  icon: const Icon(Icons.map_outlined),
                  label: const Text('Другой навигатор'),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: () {
                    Clipboard.setData(
                        ClipboardData(text: '${s.name}, ${s.addr}'));
                    Navigator.pop(ctx);
                    ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(content: Text('Адрес скопирован')));
                  },
                  icon: const Icon(Icons.copy),
                  label: const Text('Адрес'),
                ),
              ),
            ]),
          ],
        ),
      ),
    ),
  );
}

Future<void> showPlacePicker(BuildContext context, AppState st) {
  return showModalBottomSheet(
    context: context,
    showDragHandle: true,
    isScrollControlled: true,
    builder: (ctx) => Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(ctx).viewInsets.bottom),
      child: _PlacePicker(st: st),
    ),
  );
}

class _PlacePicker extends StatefulWidget {
  const _PlacePicker({required this.st});
  final AppState st;
  @override
  State<_PlacePicker> createState() => _PlacePickerState();
}

class _PlacePickerState extends State<_PlacePicker> {
  Timer? _t;
  List<Place> _res = [];
  bool _busy = false;
  String? _err;

  void _search(String q) {
    _t?.cancel();
    if (q.trim().length < 2) {
      setState(() => _res = []);
      return;
    }
    _t = Timer(const Duration(milliseconds: 450), () async {
      setState(() => _busy = true);
      try {
        final r = await Api.geocode(q.trim());
        if (mounted) {
          setState(() {
            _res = r;
            _err = null;
          });
        }
      } catch (_) {
        if (mounted) setState(() => _err = 'Поиск недоступен');
      } finally {
        if (mounted) setState(() => _busy = false);
      }
    });
  }

  @override
  void dispose() {
    _t?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text('Где искать',
                style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
            const SizedBox(height: 10),
            FilledButton.tonalIcon(
              onPressed: () {
                Navigator.pop(context);
                widget.st.setPlace(null);
              },
              icon: const Icon(Icons.my_location),
              label: const Text('Моё местоположение'),
            ),
            const SizedBox(height: 10),
            TextField(
              autofocus: true,
              decoration: InputDecoration(
                hintText: 'Город или адрес: Veghel, Reims, Aachen…',
                prefixIcon: const Icon(Icons.search),
                suffixIcon: _busy
                    ? const Padding(
                        padding: EdgeInsets.all(12),
                        child: SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(strokeWidth: 2)))
                    : null,
                border: const OutlineInputBorder(),
              ),
              onChanged: _search,
            ),
            if (_err != null)
              Padding(
                  padding: const EdgeInsets.all(12), child: Text(_err!)),
            ConstrainedBox(
              constraints: const BoxConstraints(maxHeight: 320),
              child: ListView(
                shrinkWrap: true,
                children: [
                  for (final p in _res)
                    ListTile(
                      leading: const Icon(Icons.place_outlined),
                      title: Text(p.name,
                          maxLines: 2, overflow: TextOverflow.ellipsis),
                      onTap: () {
                        Navigator.pop(context);
                        widget.st.setPlace(Place(p.lat, p.lng, p.shortName));
                      },
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

Widget _stateBody(BuildContext context, AppState st, Widget Function() ok) {
  if (st.loading && st.data == null) {
    return const Center(child: CircularProgressIndicator());
  }
  if (st.error != null && st.data == null) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          const Icon(Icons.cloud_off, size: 48),
          const SizedBox(height: 8),
          Text('Не удалось загрузить цены\n${st.error}',
              textAlign: TextAlign.center),
          const SizedBox(height: 12),
          FilledButton(onPressed: st.load, child: const Text('Повторить')),
        ]),
      ),
    );
  }
  return ok();
}

// ---------------- Лучшая цена ----------------

class BestPage extends StatelessWidget {
  const BestPage({super.key, required this.st});
  final AppState st;

  @override
  Widget build(BuildContext context) {
    return RefreshIndicator(
      onRefresh: st.load,
      child: ListView(
        padding: const EdgeInsets.only(bottom: 24),
        children: [
          ControlsBar(st: st),
          if (st.loading && st.data != null) const LinearProgressIndicator(),
          _stateBody(context, st, () => _content(context)),
        ],
      ),
    );
  }

  Widget _content(BuildContext context) {
    final p = st.priced;
    final exact = p.where((s) => s.exact).toList();
    final top = exact.isNotEmpty ? exact.first : (p.isNotEmpty ? p.first : null);
    final hint = Theme.of(context).hintColor;
    final children = <Widget>[];

    if (top != null) {
      final prices = p.map((s) => s.price!).toList()..sort();
      final med = prices[prices.length ~/ 2];
      final save = (med - top.price!) * 50;
      children.add(Card(
        margin: const EdgeInsets.fromLTRB(14, 10, 14, 6),
        color: kGreen,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: DefaultTextStyle(
            style: const TextStyle(color: Colors.white),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(children: [
                  Text('Дешевле всего в радиусе ${st.radius} км',
                      style: const TextStyle(color: Colors.white70)),
                  if (!top.exact) ...[
                    const SizedBox(width: 6),
                    const ApproxBadge(text: '≈ ориентир'),
                  ],
                ]),
                Text.rich(TextSpan(children: [
                  TextSpan(
                      text: fmtPrice(top.price),
                      style: const TextStyle(
                          fontSize: 46,
                          fontWeight: FontWeight.w800,
                          color: Colors.white)),
                  const TextSpan(
                      text: ' €/л',
                      style: TextStyle(fontSize: 18, color: Colors.white70)),
                ])),
                Text('${top.flag} ${top.name}',
                    style: const TextStyle(
                        fontWeight: FontWeight.w700, fontSize: 16)),
                Text(
                    [
                      top.addr,
                      fmtKm(top.dist),
                      kFuelNames[top.fuel] ?? '',
                      if (top.upd != null) ago(top.upd),
                    ].where((x) => x.isNotEmpty).join(' · '),
                    style: const TextStyle(color: Colors.white70)),
                if (save >= 0.5)
                  Text(
                      'На 50 л экономия ≈ ${save.toStringAsFixed(2).replaceAll('.', ',')} € против средней цены рядом',
                      style: const TextStyle(color: Colors.white70)),
                const SizedBox(height: 12),
                FilledButton(
                  style: FilledButton.styleFrom(
                    backgroundColor: kAmber,
                    foregroundColor: const Color(0xFF231A00),
                    minimumSize: const Size.fromHeight(48),
                  ),
                  onPressed: () => st.nav == 'ask'
                      ? showStationSheet(context, st, top)
                      : Nav.byPref(context, top, st.nav),
                  child: const Text('Поехать сюда →',
                      style: TextStyle(fontWeight: FontWeight.w800)),
                ),
              ],
            ),
          ),
        ),
      ));
      final ax = p.where((s) => !s.exact).toList();
      if (exact.isNotEmpty &&
          ax.isNotEmpty &&
          ax.first.price! < top.price! - 0.005) {
        final a = ax.first;
        children.add(Card(
          margin: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
          child: ListTile(
            leading: const ApproxBadge(),
            title: Text(
                'Возможно дешевле: ${fmtPrice(a.price)} — ${a.flag} ${a.name}, ${fmtKm(a.dist)}'),
            subtitle: const Text(
                'Ориентир ANWB, точность ±0,10–0,25 €. Проверьте на месте.'),
            onTap: () => showStationSheet(context, st, a),
          ),
        ));
      }
    } else {
      children.add(Padding(
        padding: const EdgeInsets.all(28),
        child: Text(
            'В радиусе ${st.radius} км нет заправок с ценой.\nУвеличьте радиус или выберите другое место.',
            textAlign: TextAlign.center,
            style: TextStyle(color: hint)),
      ));
    }

    for (final c in ['NL', 'BE', 'DE', 'FR']) {
      final inC = p.where((s) => s.c == c).toList();
      final best = inC.isEmpty ? null : inC.first;
      final any = st.stations.any((s) => s.c == c);
      final inRange = st.data?.countries.contains(c) ?? false;
      final sub = best != null
          ? '${best.name} · ${fmtKm(best.dist)}${best.exact ? '' : ' · ≈'}'
          : any
              ? 'Заправки есть, цен нет'
              : inRange
                  ? 'В радиусе нет заправок'
                  : 'Вне радиуса';
      final ref = _refRow(context, c);
      children.add(Card(
        margin: const EdgeInsets.symmetric(horizontal: 14, vertical: 5),
        child: InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: best == null ? null : () => showStationSheet(context, st, best),
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(children: [
              Row(children: [
                Text(kFlags[c]!, style: const TextStyle(fontSize: 28)),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(kCountryNames[c]!,
                            style:
                                const TextStyle(fontWeight: FontWeight.w700)),
                        Text(sub,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(color: hint, fontSize: 13)),
                      ]),
                ),
                Text(fmtPrice(best?.price),
                    style: TextStyle(
                        fontSize: 22,
                        fontWeight: FontWeight.w800,
                        color: tierColor(context, st.tier(best?.price)))),
              ]),
              if (ref != null) ...[const Divider(height: 18), ref],
            ]),
          ),
        ),
      ));
    }
    children.add(Padding(
      padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
      child: Text(
          'Франция и Германия — официальные цены. Нидерланды и Бельгия — ориентир по открытой карте ANWB (±0,10–0,25 €).',
          style: TextStyle(color: hint, fontSize: 12.5)),
    ));
    return Column(children: children);
  }

  Widget? _refRow(BuildContext context, String c) {
    final hint = Theme.of(context).hintColor;
    final r = st.refs?.byCountry[c];
    String dm(String? d) =>
        d == null || d.length < 10 ? '' : ' ${d.substring(8, 10)}.${d.substring(5, 7)}';
    Widget row(String l, double? p, {VoidCallback? onTap}) => InkWell(
          onTap: onTap,
          child: Row(children: [
            Expanded(
                child: Text(l, style: TextStyle(color: hint, fontSize: 13))),
            if (p != null)
              Text(fmtPrice(p),
                  style: const TextStyle(fontWeight: FontWeight.w700)),
          ]),
        );
    if (c == 'DE') {
      return row('Цены в Германии меняются много раз в день', null);
    }
    if (r == null) return null;
    if (c == 'NL' && r.price != null) {
      return row('Средняя по стране (CBS${dm(r.date)})', r.price);
    }
    if (c == 'BE' && r.price != null) {
      return row('Максимальная цена по закону${dm(r.date)}', r.price);
    }
    if (c == 'FR' && r.cheapest.isNotEmpty) {
      final s = r.cheapest.first;
      return row('Дешевле всего во Франции: ${s.name}', s.price,
          onTap: () => showStationSheet(context, st, s));
    }
    return null;
  }
}

// ---------------- Рядом ----------------

class NearPage extends StatelessWidget {
  const NearPage({super.key, required this.st});
  final AppState st;

  @override
  Widget build(BuildContext context) {
    final list = st.sorted;
    return RefreshIndicator(
      onRefresh: st.load,
      child: ListView.builder(
        padding: const EdgeInsets.only(bottom: 24),
        itemCount: list.length + 2,
        itemBuilder: (context, i) {
          if (i == 0) {
            return Column(children: [
              ControlsBar(st: st),
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 4, 14, 4),
                child: Row(children: [
                  Expanded(
                      child: Text('${list.length} заправок · ${st.radius} км',
                          style: TextStyle(color: Theme.of(context).hintColor))),
                  SegmentedButton<bool>(
                    showSelectedIcon: false,
                    style: const ButtonStyle(
                        visualDensity: VisualDensity.compact),
                    segments: const [
                      ButtonSegment(value: false, label: Text('дешевле')),
                      ButtonSegment(value: true, label: Text('ближе')),
                    ],
                    selected: {st.sortByDist},
                    onSelectionChanged: (s) => st.setSort(s.first),
                  ),
                ]),
              ),
              if (st.loading && st.data != null)
                const LinearProgressIndicator(),
            ]);
          }
          if (i == 1) {
            if (st.data == null || st.error != null && list.isEmpty) {
              return SizedBox(
                  height: 300, child: _stateBody(context, st, () => const SizedBox()));
            }
            if (list.isEmpty) {
              return Padding(
                padding: const EdgeInsets.all(32),
                child: Text('Ничего не найдено в радиусе ${st.radius} км',
                    textAlign: TextAlign.center),
              );
            }
            return const SizedBox.shrink();
          }
          return StationTile(st: st, s: list[i - 2]);
        },
      ),
    );
  }
}

// ---------------- Карта ----------------

class MapPage extends StatelessWidget {
  const MapPage({super.key, required this.st});
  final AppState st;

  @override
  Widget build(BuildContext context) {
    final c = st.center ?? kDefaultPlace;
    final center = LatLng(c.lat, c.lng);
    final dLat = st.radius / 111.0;
    final bounds = LatLngBounds(
      LatLng(c.lat - dLat, c.lng - dLat * 1.6),
      LatLng(c.lat + dLat, c.lng + dLat * 1.6),
    );
    final list = st.stations.reversed.toList(); // дешёвые рисуются сверху
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Stack(children: [
      FlutterMap(
        key: ValueKey('${c.lat},${c.lng},${st.radius}'),
        options: MapOptions(
          initialCenter: center,
          initialCameraFit: CameraFit.bounds(
              bounds: bounds, padding: const EdgeInsets.all(16)),
        ),
        children: [
          TileLayer(
            urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
            userAgentPackageName: 'com.murmuridis.murfuel',
          ),
          CircleLayer(circles: [
            CircleMarker(
              point: center,
              radius: st.radius * 1000.0,
              useRadiusInMeter: true,
              color: const Color(0x140F3D2E),
              borderColor: kGreen,
              borderStrokeWidth: 1,
            ),
          ]),
          MarkerLayer(markers: [
            for (final s in list)
              Marker(
                point: LatLng(s.lat, s.lng),
                width: 62,
                height: 26,
                alignment: Alignment.topCenter,
                child: GestureDetector(
                  onTap: () => showStationSheet(context, st, s),
                  child: _Pin(s: s, color: tierColor(context, st.tier(s.price)), dark: dark),
                ),
              ),
            Marker(
              point: center,
              width: 20,
              height: 20,
              child: Container(
                decoration: BoxDecoration(
                  color: const Color(0xFF2A7BF6),
                  shape: BoxShape.circle,
                  border: Border.all(color: Colors.white, width: 3),
                  boxShadow: const [
                    BoxShadow(color: Colors.black26, blurRadius: 4)
                  ],
                ),
              ),
            ),
          ]),
          const RichAttributionWidget(attributions: [
            TextSourceAttribution('OpenStreetMap contributors'),
          ]),
        ],
      ),
      if (st.loading) const LinearProgressIndicator(),
      Positioned(
        left: 10,
        right: 10,
        top: 10,
        child: Card(
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceAround,
              children: const [
                Text('● дёшево', style: TextStyle(color: kGood)),
                Text('● средне', style: TextStyle(color: kMid)),
                Text('● дорого', style: TextStyle(color: kBad)),
                Text('┄ ≈ ориентир', style: TextStyle(color: kApprox)),
              ],
            ),
          ),
        ),
      ),
    ]);
  }
}

class _Pin extends StatelessWidget {
  const _Pin({required this.s, required this.color, required this.dark});
  final Station s;
  final Color color;
  final bool dark;

  @override
  Widget build(BuildContext context) {
    final label = s.price == null ? '⛽' : fmtPrice(s.price).substring(0, 4);
    return Center(
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
        decoration: BoxDecoration(
          color: dark ? const Color(0xFF18201D) : Colors.white,
          borderRadius: BorderRadius.circular(9),
          border: Border.all(
              color: s.exact ? color : kApprox, width: s.exact ? 2 : 1.5),
          boxShadow: const [BoxShadow(color: Colors.black26, blurRadius: 3)],
        ),
        child: Text(label,
            style: TextStyle(
                color: color, fontWeight: FontWeight.w800, fontSize: 12.5)),
      ),
    );
  }
}

// ---------------- Ещё ----------------

class MorePage extends StatelessWidget {
  const MorePage({super.key, required this.st, required this.upd});
  final AppState st;
  final UpdateService upd;

  @override
  Widget build(BuildContext context) {
    final hint = Theme.of(context).hintColor;
    Widget note(String t) => Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Text(t, style: TextStyle(color: hint, fontSize: 13.5)),
        );
    return ListView(
      padding: const EdgeInsets.all(14),
      children: [
        Card(
          child: Column(children: [
            ListTile(
              leading: const Icon(Icons.navigation_outlined),
              title: const Text('Навигатор по кнопке «Поехать»'),
              trailing: DropdownButton<String>(
                value: st.nav,
                underline: const SizedBox(),
                items: const [
                  DropdownMenuItem(value: 'ask', child: Text('Спрашивать')),
                  DropdownMenuItem(value: 'waze', child: Text('Waze')),
                  DropdownMenuItem(value: 'google', child: Text('Google Maps')),
                  DropdownMenuItem(value: 'other', child: Text('Другой')),
                ],
                onChanged: (v) => st.setNav(v ?? 'ask'),
              ),
            ),
            ListTile(
              leading: const Icon(Icons.place_outlined),
              title: const Text('Место поиска'),
              subtitle: Text(st.center?.name ?? '—'),
              onTap: () => showPlacePicker(context, st),
            ),
            ListTile(
              leading: const Icon(Icons.refresh),
              title: const Text('Обновить цены'),
              onTap: st.load,
            ),
            ListenableBuilder(
              listenable: upd,
              builder: (context, _) => ListTile(
                leading: Icon(Icons.system_update,
                    color: upd.available ? kAmber : null),
                title: Text(upd.available
                    ? 'Доступно обновление'
                    : 'Обновление приложения'),
                subtitle: Text('Версия ${upd.currentVersion}'),
                onTap: () => Navigator.push(
                    context,
                    MaterialPageRoute(
                        builder: (_) => UpdatePage(upd: upd))),
              ),
            ),
          ]),
        ),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Источники сейчас',
                    style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                const SizedBox(height: 6),
                if (st.data == null) note('ещё не загружено'),
                for (final s in st.data?.sources ?? <SourceStatus>[])
                  Padding(
                    padding: const EdgeInsets.only(bottom: 4),
                    child: Text.rich(TextSpan(children: [
                      TextSpan(
                          text: '${kSourceNames[s.name] ?? s.name}: ',
                          style: const TextStyle(fontWeight: FontWeight.w600)),
                      TextSpan(
                          text: s.ok ? 'работает · ${s.n} шт.' : (s.error ?? 'ошибка'),
                          style: TextStyle(color: s.ok ? kGood : kBad)),
                    ])),
                  ),
              ],
            ),
          ),
        ),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('О данных',
                    style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                const SizedBox(height: 6),
                note('🇫🇷 Франция — prix-carburants.gouv.fr, Licence Ouverte 2.0, обновление каждые 10 минут.'),
                note('🇩🇪 Германия — Tankerkönig / MTS-K Bundeskartellamt, CC BY 4.0, в реальном времени, радиус до 25 км.'),
                note('🇳🇱🇧🇪 Нидерланды и Бельгия — открытых цен по заправкам нет. Показываем ориентир с карты ANWB (±0,10–0,25 €) и официальные данные: средняя цена CBS (NL), максимальная цена FOD Economie (BE).'),
                note('Карта и поиск мест — © OpenStreetMap.'),
                TextButton.icon(
                  onPressed: () => launchUrl(Uri.parse(kApiBase),
                      mode: LaunchMode.externalApplication),
                  icon: const Icon(Icons.open_in_new),
                  label: const Text('Веб-версия: murfuel.pages.dev'),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
