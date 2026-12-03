import 'package:flutter/material.dart';

class EnchantedBackground extends StatelessWidget {
  const EnchantedBackground({
    super.key,
    required this.child,
    this.subtle = false,
  });
  final Widget child;
  final bool subtle;
  @override
  Widget build(BuildContext context) => Stack(
    fit: StackFit.expand,
    children: [
      Image.asset(
        'assets/caldero-hall.png',
        fit: BoxFit.cover,
        alignment: Alignment.centerLeft,
      ),
      ColoredBox(color: Color.fromRGBO(15, 29, 25, subtle ? .78 : .38)),
      child,
    ],
  );
}
