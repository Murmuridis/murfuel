import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'pages.dart';
import 'state.dart';
import 'updater.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final prefs = await SharedPreferences.getInstance();
  final st = AppState(prefs);
  final upd = UpdateService(prefs);
  runApp(MurFuelApp(st: st, upd: upd));
  st.load();
  upd.init();
}

class MurFuelApp extends StatelessWidget {
  const MurFuelApp({super.key, required this.st, required this.upd});
  final AppState st;
  final UpdateService upd;

  ThemeData _theme(Brightness b) => ThemeData(
        useMaterial3: true,
        brightness: b,
        colorScheme: ColorScheme.fromSeed(
          seedColor: kGreen,
          brightness: b,
          secondary: kAmber,
        ),
        cardTheme: const CardThemeData(
          elevation: 0.5,
          shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.all(Radius.circular(14))),
        ),
      );

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'MurFuel',
      debugShowCheckedModeBanner: false,
      theme: _theme(Brightness.light),
      darkTheme: _theme(Brightness.dark),
      home: HomeShell(st: st, upd: upd),
    );
  }
}

class HomeShell extends StatefulWidget {
  const HomeShell({super.key, required this.st, required this.upd});
  final AppState st;
  final UpdateService upd;

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  int _tab = 0;
  String? _shownNotice;

  @override
  void initState() {
    super.initState();
    widget.st.addListener(_onState);
  }

  @override
  void dispose() {
    widget.st.removeListener(_onState);
    super.dispose();
  }

  void _onState() {
    final n = widget.st.notice;
    if (n != null && n != _shownNotice && mounted) {
      _shownNotice = n;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(n)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final st = widget.st;
    return ListenableBuilder(
      listenable: Listenable.merge([st, widget.upd]),
      builder: (context, _) => Scaffold(
        appBar: AppBar(
          backgroundColor: kGreen,
          foregroundColor: Colors.white,
          titleSpacing: 12,
          title: Row(children: [
            Image.asset('assets/icon/ic_launcher_xhdpi.png',
                width: 30, height: 30),
            const SizedBox(width: 8),
            const Text('MurFuel',
                style: TextStyle(fontWeight: FontWeight.w800)),
          ]),
          actions: [
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: ActionChip(
                backgroundColor: Colors.white.withAlpha(30),
                side: BorderSide.none,
                labelStyle: const TextStyle(color: Colors.white),
                avatar: Icon(
                    st.center?.gps == true
                        ? Icons.my_location
                        : Icons.place_outlined,
                    size: 18,
                    color: Colors.white),
                label: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 150),
                  child: Text(st.center?.name ?? 'Определяю…',
                      overflow: TextOverflow.ellipsis),
                ),
                onPressed: () => showPlacePicker(context, st),
              ),
            ),
          ],
        ),
        body: IndexedStack(
          index: _tab,
          children: [
            BestPage(st: st),
            NearPage(st: st),
            _tab == 2 ? MapPage(st: st) : const SizedBox(),
            MorePage(st: st, upd: widget.upd),
          ],
        ),
        bottomNavigationBar: NavigationBar(
          selectedIndex: _tab,
          onDestinationSelected: (i) => setState(() => _tab = i),
          destinations: [
            const NavigationDestination(
                icon: Icon(Icons.emoji_events_outlined),
                selectedIcon: Icon(Icons.emoji_events),
                label: 'Лучшая цена'),
            const NavigationDestination(
                icon: Icon(Icons.local_gas_station_outlined),
                selectedIcon: Icon(Icons.local_gas_station),
                label: 'Рядом'),
            const NavigationDestination(
                icon: Icon(Icons.map_outlined),
                selectedIcon: Icon(Icons.map),
                label: 'Карта'),
            NavigationDestination(
                icon: Badge(
                    isLabelVisible: widget.upd.available,
                    child: const Icon(Icons.settings_outlined)),
                selectedIcon: const Icon(Icons.settings),
                label: 'Ещё'),
          ],
        ),
      ),
    );
  }
}
