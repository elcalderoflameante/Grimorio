class ModifierSelection {
  final String groupName;
  final String optionName;
  final int quantity;

  const ModifierSelection({
    this.groupName = '',
    required this.optionName,
    required this.quantity,
  });

  factory ModifierSelection.fromJson(Map<String, dynamic> json) =>
      ModifierSelection(
        groupName: json['groupName'] as String? ?? '',
        optionName: json['optionName'] as String? ?? '',
        quantity: (json['quantity'] as num?)?.toInt() ?? 1,
      );

  String get label {
    final name = optionName.trim();
    if (name.isEmpty) return '';
    return quantity > 1 ? '$name x$quantity' : name;
  }
}

class StationItem {
  final String orderItemId;
  final String orderId;
  final int orderNumber;
  final String orderType;
  final String? tableCode;
  final String? customerName;
  final String? orderNotes;
  final String itemName;
  final String? comboOrderItemId;
  final String? comboName;
  final int? comboQuantity;
  final String? componentName;
  final String? promotionName;
  final int quantity;
  String? notes;
  final bool isTakeout;
  String status;
  final DateTime confirmedAt;
  final DateTime queuedAt;
  final DateTime? updatedAt;
  final String changeKind;
  final List<ModifierSelection> modifierSelections;

  StationItem({
    required this.orderItemId,
    required this.orderId,
    required this.orderNumber,
    required this.orderType,
    this.tableCode,
    this.customerName,
    this.orderNotes,
    required this.itemName,
    this.comboOrderItemId,
    this.comboName,
    this.comboQuantity,
    this.componentName,
    this.promotionName,
    required this.quantity,
    this.notes,
    this.isTakeout = false,
    required this.status,
    required this.confirmedAt,
    DateTime? queuedAt,
    this.updatedAt,
    this.changeKind = '',
    this.modifierSelections = const [],
  }) : queuedAt = queuedAt ?? confirmedAt;

  factory StationItem.fromJson(Map<String, dynamic> json) => StationItem(
    orderItemId: json['orderItemId'] as String,
    orderId: json['orderId'] as String,
    orderNumber: (json['orderNumber'] as num?)?.toInt() ?? 0,
    orderType: json['orderType'] as String? ?? '',
    tableCode: json['tableCode'] as String?,
    customerName: json['customerName'] as String?,
    orderNotes: json['orderNotes'] as String?,
    itemName: json['itemName'] as String? ?? '',
    comboOrderItemId: json['comboOrderItemId'] as String?,
    comboName: json['comboName'] as String?,
    comboQuantity: (json['comboQuantity'] as num?)?.toInt(),
    componentName: json['componentName'] as String?,
    promotionName: json['promotionName'] as String?,
    quantity: (json['quantity'] as num?)?.toInt() ?? 0,
    notes: json['notes'] as String?,
    isTakeout: json['isTakeout'] as bool? ?? false,
    status: json['status'] as String? ?? 'Pending',
    confirmedAt:
        DateTime.tryParse(json['confirmedAt'] as String? ?? '') ??
        DateTime.now(),
    queuedAt:
        DateTime.tryParse(json['queuedAt'] as String? ?? '') ??
        DateTime.tryParse(json['confirmedAt'] as String? ?? '') ??
        DateTime.now(),
    updatedAt: DateTime.tryParse(json['updatedAt'] as String? ?? ''),
    changeKind: json['changeKind'] as String? ?? '',
    modifierSelections: (json['modifierSelections'] as List<dynamic>? ?? [])
        .map((e) => ModifierSelection.fromJson(e as Map<String, dynamic>))
        .toList(),
  );

  bool get isComboComponent =>
      comboOrderItemId?.isNotEmpty == true &&
      comboName?.trim().isNotEmpty == true;

  String get displayName =>
      isComboComponent && componentName?.trim().isNotEmpty == true
      ? componentName!
      : itemName;

  String get orderLabel {
    if (tableCode != null) return 'Mesa $tableCode';
    if (customerName != null) return customerName!;
    return '#$orderNumber';
  }
}
