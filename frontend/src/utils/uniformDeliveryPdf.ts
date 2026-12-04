import type { UniformDelivery } from '../types/employeeUniforms';
import { UNIFORM_CONDITION_LABELS, UNIFORM_USAGE_LABELS } from '../types/employeeUniforms';

export async function downloadUniformDelivery(delivery: UniformDelivery, branchName: string) {
  const { default: jsPDF } = await import('jspdf');
  const pdf = new jsPDF();
  let y = 20;
  const text = (value: string, bold = false, size = 10) => {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal'); pdf.setFontSize(size);
    const lines = pdf.splitTextToSize(value, 174) as string[];
    for (const line of lines) {
      if (y > 275) { pdf.addPage(); y = 20; }
      pdf.text(line, 18, y); y += size * .45 + 2;
    }
  };
  text(branchName, true, 13);
  text('ACTA DE ENTREGA DE UNIFORMES', true, 14);
  if (delivery.cancelledAt) text('ANULADA - ' + (delivery.cancellationReason ?? ''), true);
  text(`Fecha de entrega: ${delivery.deliveryDate.split('-').reverse().join('/')}`);
  text(`Empleado: ${delivery.employeeName}`, true);
  text(`Identificacion: ${delivery.employeeIdentification}`);
  text(`Entregado por: ${delivery.deliveredByName}`);
  y += 4;
  for (const item of delivery.items) {
    text(`${item.quantity} x ${item.garment}${item.size ? ` - Talla: ${item.size}` : ''}`, true);
    text(`Estado: ${UNIFORM_USAGE_LABELS[item.usageState]} | Condicion: ${UNIFORM_CONDITION_LABELS[item.condition]}`);
    text(item.requiresReturn ? 'Prenda sujeta a devolucion.' : 'Sin requisito de devolucion.');
    if (item.notes) text(`Observaciones: ${item.notes}`);
    y += 3;
  }
  if (delivery.notes) text(`Observaciones de la entrega: ${delivery.notes}`);
  y += 4;
  text('Recibi las prendas y cantidades descritas, en las condiciones indicadas.');
  if (y > 235) { pdf.addPage(); y = 25; }
  y += 18;
  text('_______________________________       _______________________________');
  text('Firma del empleado                                      Firma de quien entrega');
  y += 5;
  text(`Registro: ${delivery.id}`, false, 8);
  pdf.save(`uniformes-${delivery.deliveryDate}-${delivery.id.slice(0, 8)}.pdf`);
}
