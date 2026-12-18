namespace Grimorio.Application.DTOs;

// ── TaxRate ───────────────────────────────────────────────────────────────────

public class TaxRateDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public decimal Percentage { get; set; }
    public string SriCode { get; set; } = string.Empty;
    public bool IsDefault { get; set; }
    public bool IsActive { get; set; }
}

public class UpsertTaxRateDto
{
    public string Name { get; set; } = string.Empty;
    public decimal Percentage { get; set; }
    public string SriCode { get; set; } = string.Empty;
    public bool IsDefault { get; set; }
    public bool IsActive { get; set; } = true;
}

// ── BranchTaxConfig ───────────────────────────────────────────────────────────

public class BranchTaxConfigDto
{
    public Guid? Id { get; set; }
    public string Ruc { get; set; } = string.Empty;
    public string RazonSocial { get; set; } = string.Empty;
    public string? NombreComercial { get; set; }
    public string Direccion { get; set; } = string.Empty;
    public string CodigoEstablecimiento { get; set; } = "001";
    public string PuntoEmision { get; set; } = "001";
    public string Ambiente { get; set; } = "1";
    public string? ContribuyenteEspecial { get; set; }
    public bool ObligadoContabilidad { get; set; }
    public long SecuencialInicial { get; set; } = 1;
    public long Secuencial { get; set; }
}

// ── SRI Certificado ───────────────────────────────────────────────────────────

public class SriCertificateStatusDto
{
    public bool HasCertificate { get; set; }
    public string? FileName { get; set; }
    public DateTime? ExpiresAt { get; set; }
    public bool IsExpired => ExpiresAt.HasValue && ExpiresAt.Value < DateTime.UtcNow;
    public string? UploadedAt { get; set; }
}

// ── Documento Electrónico ─────────────────────────────────────────────────────

public class ElectronicDocumentBytesDto
{
    public Guid Id { get; set; }
    public string NumeroFactura { get; set; } = string.Empty;
    public byte[]? RidePdf { get; set; }
    public string? XmlSigned { get; set; }
    public string? XmlAuthorized { get; set; }
    public string? XmlResponseSri { get; set; }
}

public class ElectronicDocumentDto
{
    public InvoiceAnnulmentAuditDto? Annulment { get; set; }
    public Guid Id { get; set; }
    public Guid OrderPaymentId { get; set; }
    public Guid OrderId { get; set; }
    public int OrderNumber { get; set; }
    public string ClaveAcceso { get; set; } = string.Empty;
    public string NumeroFactura { get; set; } = string.Empty;
    public long Secuencial { get; set; }
    public string Environment { get; set; } = "1";
    public string Status { get; set; } = string.Empty;

    public decimal TotalSinImpuestos { get; set; }
    public decimal TotalDescuento { get; set; }
    public decimal TotalIva { get; set; }
    public decimal ImporteTotal { get; set; }

    public string? NumeroAutorizacion { get; set; }
    public DateTime? FechaAutorizacion { get; set; }
    public string? ErrorMessage { get; set; }
    public DateTime? SentAt { get; set; }
    public int RetryCount { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime EmissionDate { get; set; }
    public DateTime OriginalEmissionDate { get; set; }
    public bool IsContingencyEmission { get; set; }
    public string? ContingencyReason { get; set; }
    public string? ContingencyUserName { get; set; }

    public bool HasRide { get; set; }
    public bool HasXml { get; set; }
    public bool HasXmlResponse { get; set; }
    public string EmailStatus { get; set; } = string.Empty;
    public string? EmailRecipient { get; set; }
    public DateTime? EmailSentAt { get; set; }
    public string? EmailErrorMessage { get; set; }
    public int EmailRetryCount { get; set; }
}

// ── SmtpConfig ────────────────────────────────────────────────────────────────

public class SmtpConfigDto
{
    public string Host { get; set; } = string.Empty;
    public int Port { get; set; } = 587;
    public string Username { get; set; } = string.Empty;
    public string FromEmail { get; set; } = string.Empty;
    public string FromName { get; set; } = string.Empty;
    public bool EnableSsl { get; set; } = true;
    public bool IsActive { get; set; } = true;
    public bool HasPassword { get; set; }
}

public class UpsertSmtpConfigDto
{
    public string Host { get; set; } = string.Empty;
    public int Port { get; set; } = 587;
    public string Username { get; set; } = string.Empty;
    public string? Password { get; set; }   // null = mantener contraseña actual
    public string FromEmail { get; set; } = string.Empty;
    public string FromName { get; set; } = string.Empty;
    public bool EnableSsl { get; set; } = true;
    public bool IsActive { get; set; } = true;
}

// ── PaymentMethodConfig ───────────────────────────────────────────────────────

public class PaymentMethodConfigDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Color { get; set; } = "#1677ff";
    public bool IsCash { get; set; }
    public bool IsCard { get; set; }
    public string Purpose { get; set; } = "Standard";
    public bool IsActive { get; set; }
    public int SortOrder { get; set; }
}

public class CreatePaymentMethodConfigDto
{
    public string Name { get; set; } = string.Empty;
    public string Color { get; set; } = "#1677ff";
    public bool IsCash { get; set; }
    public bool IsCard { get; set; }
    public string Purpose { get; set; } = "Standard";
    public int SortOrder { get; set; }
}

public class UpdatePaymentMethodConfigDto
{
    public string Name { get; set; } = string.Empty;
    public string Color { get; set; } = "#1677ff";
    public bool IsCash { get; set; }
    public bool IsCard { get; set; }
    public string Purpose { get; set; } = "Standard";
    public bool IsActive { get; set; }
    public int SortOrder { get; set; }
}

public class CardBankDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public bool IsActive { get; set; }
    public int SortOrder { get; set; }
}

public class CreateCardBankDto
{
    public string Name { get; set; } = string.Empty;
    public int SortOrder { get; set; }
}

public class UpdateCardBankDto
{
    public string Name { get; set; } = string.Empty;
    public bool IsActive { get; set; }
    public int SortOrder { get; set; }
}

// ── Customer ──────────────────────────────────────────────────────────────────

public class CustomerDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? TaxId { get; set; }
    public string TaxIdType { get; set; } = string.Empty;
    public string? Address { get; set; }
    public string? Phone { get; set; }
    public string? Email { get; set; }
    public bool IsActive { get; set; }
}

public class SalesPageDto
{
    public int TotalCount { get; set; }
    public decimal TotalAmount { get; set; }
    public List<OrderPaymentDto> Items { get; set; } = [];
    public List<SalesMethodTotalDto> MethodTotals { get; set; } = [];
    public List<SalesFilterOptionDto> Cashiers { get; set; } = [];
    public List<SalesFilterOptionDto> Registers { get; set; } = [];
}

public class SalesMethodTotalDto
{
    public Guid MethodId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Color { get; set; } = "#1677ff";
    public decimal Total { get; set; }
}

public class SalesFilterOptionDto
{
    public Guid Id { get; set; }
    public string Label { get; set; } = string.Empty;
}

public class CustomerSalesDto
{
    public int TotalCount { get; set; }
    public decimal TotalAmount { get; set; }
    public List<OrderPaymentDto> Items { get; set; } = [];
}

public class CreateCustomerDto
{
    public string Name { get; set; } = string.Empty;
    public string? TaxId { get; set; }
    public string TaxIdType { get; set; } = "FinalConsumer";
    public string? Address { get; set; }
    public string? Phone { get; set; }
    public string? Email { get; set; }
}

public class UpdateCustomerDto
{
    public string Name { get; set; } = string.Empty;
    public string? TaxId { get; set; }
    public string TaxIdType { get; set; } = "FinalConsumer";
    public string? Address { get; set; }
    public string? Phone { get; set; }
    public string? Email { get; set; }
    public bool IsActive { get; set; }
}

// ── CashSession ───────────────────────────────────────────────────────────────

public class CashRegisterDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string? Description { get; set; }
    public bool IsActive { get; set; }
    public bool HasOpenSession { get; set; }
}

public class CreateCashRegisterDto
{
    public string Name { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string? Description { get; set; }
}

public class UpdateCashRegisterDto
{
    public string Name { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string? Description { get; set; }
    public bool IsActive { get; set; }
}

public class PaymentMethodTotalDto
{
    public Guid MethodId { get; set; }
    public string MethodName { get; set; } = string.Empty;
    public string MethodColor { get; set; } = "#1677ff";
    public bool IsCash { get; set; }
    public decimal Total { get; set; }
}

public class CashSessionDto
{
    public Guid Id { get; set; }
    public Guid CashRegisterId { get; set; }
    public string CashRegisterName { get; set; } = string.Empty;
    public string CashRegisterCode { get; set; } = string.Empty;
    public string OpenedByName { get; set; } = string.Empty;
    public decimal OpeningBalance { get; set; }
    public DateTime OpenedAt { get; set; }
    public DateTime? ClosedAt { get; set; }
    public string? ClosedByName { get; set; }
    public decimal? ActualCash { get; set; }
    public string? CloseNotes { get; set; }
    public string Status { get; set; } = string.Empty;

    public List<PaymentMethodTotalDto> Totals { get; set; } = [];
    public decimal TotalSales { get; set; }
    public int TotalOrders { get; set; }
    public decimal TotalExpenses { get; set; }
    public decimal TotalCashExpenses { get; set; }
    public decimal TotalCash => Totals.Where(t => t.IsCash).Sum(t => t.Total);
    public decimal ExpectedCash { get; set; }
    public decimal? CashDifference { get; set; }
}

public class OpenCashSessionDto
{
    public Guid CashRegisterId { get; set; }
    public decimal OpeningBalance { get; set; }
}

public class CloseCashSessionDto
{
    public decimal ActualCash { get; set; }
    public string? Notes { get; set; }
}

// ── Payment ───────────────────────────────────────────────────────────────────

public class PaymentLineDto
{
    public DateTime? UpdatedAt { get; set; }
    public Guid Id { get; set; }
    public Guid MethodId { get; set; }
    public string MethodName { get; set; } = string.Empty;
    public string MethodColor { get; set; } = "#1677ff";
    public bool IsCash { get; set; }
    public bool IsCard { get; set; }
    public decimal AmountTendered { get; set; }
    public decimal Change { get; set; }
    public decimal NetAmount => AmountTendered - Change;
    public string? CardPaymentType { get; set; }
    public Guid? CardBankId { get; set; }
    public string? CardBankName { get; set; }
    public string? CardBrand { get; set; }
    public string? AuthorizationNumber { get; set; }
    public Guid? EmployeeId { get; set; }
    public string? EmployeeName { get; set; }
}

public class OrderPaymentDto
{
    public decimal DeliveryFee { get; set; }
    public string? CashSessionStatus { get; set; }
    public DateTime? NoteConvertedAt { get; set; }
    public string? NoteConversionReason { get; set; }
    public Guid Id { get; set; }
    public Guid OrderId { get; set; }
    public Guid? CashSessionId { get; set; }
    public Guid? CashRegisterId { get; set; }
    public string? CashRegisterName { get; set; }
    public string? CashRegisterCode { get; set; }
    public string? CashierName { get; set; }
    public int OrderNumber { get; set; }
    public string? OrderType { get; set; }
    public Guid? CustomerId { get; set; }
    public string? CustomerName { get; set; }
    public string? CustomerTaxId { get; set; }
    public string? TableCode { get; set; }
    public string DocumentType { get; set; } = string.Empty;
    public decimal OrderAmount { get; set; }
    public DateTime PaidAt { get; set; }
    public List<PaymentLineDto> Lines { get; set; } = [];
    public List<OrderPaymentItemDto> Items { get; set; } = [];
    public Guid? ElectronicDocumentId { get; set; }
    public string? ElectronicDocumentNumber { get; set; }
    public string? ElectronicDocumentStatus { get; set; }
}

public class OrderPaymentItemDto
{
    public Guid Id { get; set; }
    public Guid OrderItemId { get; set; }
    public string ItemName { get; set; } = string.Empty;
    public List<ModifierSelectionDto> ModifierSelections { get; set; } = [];
    public decimal Quantity { get; set; }
    public decimal UnitPrice { get; set; }
    public decimal Total { get; set; }
}

public class ThermalReceiptDto
{
    public Guid PaymentId { get; set; }
    public Guid OrderId { get; set; }
    public string DocumentType { get; set; } = string.Empty;
    public int OrderNumber { get; set; }
    public string? OrderType { get; set; }
    public string? TableCode { get; set; }
    public DateTime PaidAt { get; set; }
    public string? CashRegisterName { get; set; }
    public string? CashRegisterCode { get; set; }
    public string? CashierName { get; set; }
    public ThermalReceiptIssuerDto Issuer { get; set; } = new();
    public ThermalReceiptCustomerDto Customer { get; set; } = new();
    public List<ThermalReceiptItemDto> Items { get; set; } = [];
    public List<PaymentLineDto> Payments { get; set; } = [];
    public ThermalReceiptTotalsDto Totals { get; set; } = new();
    public ThermalReceiptElectronicDocumentDto? ElectronicDocument { get; set; }
}

public class ThermalReceiptIssuerDto
{
    public string BusinessName { get; set; } = string.Empty;
    public string? TradeName { get; set; }
    public string Ruc { get; set; } = string.Empty;
    public string Address { get; set; } = string.Empty;
    public string? Phone { get; set; }
    public string? Email { get; set; }
    public string EstablishmentCode { get; set; } = "001";
    public string EmissionPoint { get; set; } = "001";
    public string Environment { get; set; } = "1";
    public bool AccountingRequired { get; set; }
}

public class ThermalReceiptCustomerDto
{
    public string Name { get; set; } = "Consumidor final";
    public string? TaxId { get; set; }
    public string? Address { get; set; }
    public string? Phone { get; set; }
    public string? Email { get; set; }
}

public class ThermalReceiptItemDto
{
    public string Name { get; set; } = string.Empty;
    public decimal Quantity { get; set; }
    public decimal UnitPrice { get; set; }
    public decimal Total { get; set; }
}

public class ThermalReceiptTotalsDto
{
    public decimal Subtotal { get; set; }
    public decimal Discount { get; set; }
    public decimal Tax { get; set; }
    public decimal Total { get; set; }
    public decimal Tendered { get; set; }
    public decimal Change { get; set; }
}

public class ThermalReceiptElectronicDocumentDto
{
    public Guid Id { get; set; }
    public string Number { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public string? AuthorizationNumber { get; set; }
    public DateTime? AuthorizedAt { get; set; }
    public string AccessKey { get; set; } = string.Empty;
}

public class SalesProfitabilityReportDto
{
    public DateTime? FromUtc { get; set; }
    public DateTime? ToUtc { get; set; }
    public Guid? CashRegisterId { get; set; }
    public string? CashRegisterName { get; set; }
    public decimal GrossSales { get; set; }
    public decimal NetSales { get; set; }
    public decimal TaxAmount { get; set; }
    public decimal FoodCost { get; set; }
    public decimal GrossProfit { get; set; }
    public decimal FoodCostPercentage { get; set; }
    public decimal GrossMarginPercentage { get; set; }
    public int TotalOrders { get; set; }
    public decimal TotalItems { get; set; }
    public int MissingCostLines { get; set; }
    public int ConversionWarningLines { get; set; }
    public List<SalesProfitabilityItemDto> Items { get; set; } = [];
    public List<SalesProfitabilityBreakdownDto> SalesBreakdown { get; set; } = [];
    public List<SalesProfitabilityBreakdownDto> Promotions { get; set; } = [];
    public List<SalesProfitabilityCashRegisterDto> CashRegisters { get; set; } = [];
}

public class SalesProfitabilityItemDto
{
    public Guid MenuItemId { get; set; }
    public string MenuItemName { get; set; } = string.Empty;
    public string? InternalCode { get; set; }
    public string CategoryName { get; set; } = string.Empty;
    public Guid? CostCenterId { get; set; }
    public string? CostCenterName { get; set; }
    public decimal Quantity { get; set; }
    public decimal GrossSales { get; set; }
    public decimal NetSales { get; set; }
    public decimal TaxAmount { get; set; }
    public decimal UnitRecipeCost { get; set; }
    public decimal TotalFoodCost { get; set; }
    public decimal GrossProfit { get; set; }
    public decimal FoodCostPercentage { get; set; }
    public decimal GrossMarginPercentage { get; set; }
    public bool HasMissingCosts { get; set; }
    public bool HasConversionWarnings { get; set; }
}

public class SalesProfitabilityBreakdownDto : SalesProfitabilityItemDto
{
    public string RowKey { get; set; } = string.Empty;
    public string SaleKind { get; set; } = "Regular";
    public Guid? PromotionId { get; set; }
    public string? PromotionName { get; set; }
    public decimal? PairEquivalents { get; set; }
    public decimal DiscountAmount { get; set; }
    public int TotalOrders { get; set; }
    public bool HasEstimatedQuantities { get; set; }
}

public class SalesProfitabilityCashRegisterDto
{
    public Guid? CashRegisterId { get; set; }
    public string CashRegisterName { get; set; } = string.Empty;
    public decimal GrossSales { get; set; }
    public decimal NetSales { get; set; }
    public decimal FoodCost { get; set; }
    public decimal GrossProfit { get; set; }
    public decimal FoodCostPercentage { get; set; }
    public int TotalOrders { get; set; }
}

public class AddPaymentLineDto
{
    public Guid MethodId { get; set; }
    public decimal AmountTendered { get; set; }
    public string? CardPaymentType { get; set; }
    public Guid? CardBankId { get; set; }
    public string? CardBrand { get; set; }
    public string? AuthorizationNumber { get; set; }
    public Guid? EmployeeId { get; set; }
}

public class AddOrderPaymentDto
{
    public bool DeliveryOnly { get; set; }
    public decimal? DeliveryFee { get; set; }
    public Guid? LoyaltyMemberId { get; set; }
    public Guid IdempotencyKey { get; set; }
    public decimal OrderAmount { get; set; }
    public string DocumentType { get; set; } = "NotaDeVenta";
    public Guid? CustomerId { get; set; }
    public Guid? CashSessionId { get; set; }
    public List<AddPaymentLineDto> Lines { get; set; } = [];
    public List<AddOrderPaymentItemDto> Items { get; set; } = [];
}

public class AddOrderPaymentItemDto
{
    public Guid OrderItemId { get; set; }
    public decimal Quantity { get; set; }
}

// ── InvoiceTemplate ───────────────────────────────────────────────────────────

public class ConvertSaleNoteDto
{
    public Guid CustomerId { get; set; }
    public string Reason { get; set; } = string.Empty;
}

public class GenerateElectronicInvoiceDto
{
    public DateTime? EmissionDate { get; set; }
    public string? ContingencyReason { get; set; }
}

public class PdfBlockDto
{
    public string Id { get; set; } = "";
    public string Type { get; set; } = "";
    public bool Visible { get; set; } = true;
    public string Label { get; set; } = "";
    // header
    public string PrimaryColor { get; set; } = "#1677ff";
    public bool ShowLogo { get; set; } = true;
    // customer
    public bool ShowEmail { get; set; } = true;
    public bool ShowPhone { get; set; } = true;
    public bool ShowAddress { get; set; } = true;
    // items
    public bool ShowAuxCode { get; set; } = false;
    public bool ShowDiscount { get; set; } = true;
    // totals
    public bool ShowZeroLines { get; set; } = true;
    // footer
    public string? CustomText { get; set; }
}

public class EmailBlockDto
{
    public string Id { get; set; } = "";
    public string Type { get; set; } = "";
    public bool Visible { get; set; } = true;
    public string Label { get; set; } = "";
    // header
    public string BgColor { get; set; } = "#1677ff";
    public string? Title { get; set; }
    public string? Subtitle { get; set; }
    // text blocks (greeting, message, legal_note, footer)
    public string? Text { get; set; }
}

public class InvoiceTemplateDto
{
    public string? LogoBase64 { get; set; }
    public string PrimaryColor { get; set; } = "#1677ff";
    public string AccentColor { get; set; } = "#e6f4ff";
    public List<PdfBlockDto> PdfBlocks { get; set; } = [];
    public string EmailSubject { get; set; } = "Factura Electrónica {numeroFactura} — {razonSocial}";
    public List<EmailBlockDto> EmailBlocks { get; set; } = [];
}

public class UpsertInvoiceTemplateDto
{
    public string? LogoBase64 { get; set; }
    public string PrimaryColor { get; set; } = "#1677ff";
    public string AccentColor { get; set; } = "#e6f4ff";
    public List<PdfBlockDto> PdfBlocks { get; set; } = [];
    public string EmailSubject { get; set; } = "Factura Electrónica {numeroFactura} — {razonSocial}";
    public List<EmailBlockDto> EmailBlocks { get; set; } = [];
}
