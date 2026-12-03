import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';

class BrasaAvatar extends StatefulWidget {
  const BrasaAvatar({
    super.key,
    required this.speaking,
    required this.listening,
    required this.thinking,
    required this.beat,
    this.active = true,
  });
  final bool speaking, listening, thinking, active;
  final int beat;
  @override
  State<BrasaAvatar> createState() => _BrasaAvatarState();
}

class _BrasaAvatarState extends State<BrasaAvatar> {
  WebViewController? controller;
  bool ready = false;
  @override
  void initState() {
    super.initState();
    // Flutter widget tests and unsupported hosts retain a branded local fallback.
    if (WebViewPlatform.instance == null || kIsWeb) return;
    controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(Colors.transparent)
      ..setNavigationDelegate(
        NavigationDelegate(
          onNavigationRequest: (request) =>
              request.url.startsWith(
                'file:///android_asset/flutter_assets/assets/avatar/',
              )
              ? NavigationDecision.navigate
              : NavigationDecision.prevent,
          onPageFinished: (_) {
            ready = true;
            updatePose();
          },
        ),
      )
      ..loadFlutterAsset('assets/avatar/index.html');
  }

  void updatePose() {
    if (!ready) return;
    controller?.runJavaScript(
      'window.brasaPose && window.brasaPose(${jsonEncode({'speaking': widget.speaking, 'listening': widget.listening, 'thinking': widget.thinking, 'beat': widget.beat, 'active': widget.active})})',
    );
  }

  @override
  void didUpdateWidget(covariant BrasaAvatar oldWidget) {
    super.didUpdateWidget(oldWidget);
    updatePose();
  }

  @override
  Widget build(BuildContext context) => controller == null
      ? Image.asset('assets/ecf_logo.png', fit: BoxFit.contain)
      : WebViewWidget(controller: controller!);
}
