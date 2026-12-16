// Ported from the production app (ScholarVault Web App v2). Keep in step with it.
// @ts-nocheck
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

export interface QuickPayReceiptDetails {
  orderId: string;
  transactionId?: string;
  amount: number;
  payerName?: string;
  payerEmail?: string;
  payerPhone?: string;
  purpose?: string;
  date?: string | Date;
}

export function generateQuickPayReceiptPdf(details: QuickPayReceiptDetails): Buffer {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const orderId = details.orderId || `SV-QP-${Date.now().toString().slice(-6)}`;
  const utr = details.transactionId || "";
  const amount = Number(details.amount) || 0;
  const payerName = (details.payerName && details.payerName.trim()) || "Valued Scholar / Institution";
  const payerEmail = (details.payerEmail && details.payerEmail.trim()) || "";
  const payerPhone = (details.payerPhone && details.payerPhone.trim()) || "";
  const purpose = (details.purpose && details.purpose.trim()) || "ScholarVault Direct Payment";
  
  const paymentDate = details.date ? new Date(details.date) : new Date();
  const formattedDate = paymentDate.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });

  // Background Canvas
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, 210, 297, "F");

  // Top Accent Bar (Prestige Gold #BF8F3A)
  doc.setFillColor(191, 143, 58);
  doc.rect(14, 12, 182, 2.5, "F");

  // Brand Name
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  doc.setTextColor(13, 13, 13);
  doc.text("Scholar", 14, 25);
  doc.setTextColor(191, 143, 58);
  doc.text("Vault", 42, 25);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text("Research & Innovation · Official Academic QuickPay Rail", 14, 31);
  doc.text("GSTIN: 33AAECS8042R1Z2 · Academic SAC: 9992 · Chennai, India", 14, 36);

  // Confirmed Badge (Green)
  doc.setFillColor(236, 253, 245);
  doc.roundedRect(144, 18, 52, 10, 2, 2, "F");
  doc.setDrawColor(5, 150, 105);
  doc.setLineWidth(0.4);
  doc.roundedRect(144, 18, 52, 10, 2, 2, "D");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(5, 150, 105);
  doc.text("PAYMENT CONFIRMED", 147.5, 24.5);

  // Grey Metadata Box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(14, 43, 182, 34, 3, 3, "FD");

  // Left Column: Payer Details
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text("PAYER DETAILS", 20, 51);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(payerName.slice(0, 45), 20, 57);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  let leftY = 63;
  if (payerEmail) {
    doc.text(payerEmail.slice(0, 45), 20, leftY);
    leftY += 5;
  }
  if (payerPhone) {
    doc.text(`+91 ${payerPhone}`, 20, leftY);
  }

  // Right Column: Order Details
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text("ORDER & SETTLEMENT REFERENCE", 115, 51);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(orderId, 115, 57);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  if (utr) {
    doc.text(`Bank Auth / UTR: ${utr}`, 115, 63);
  } else {
    doc.text("Rail: Federal Bank Omniware", 115, 63);
  }
  doc.text(`Date: ${formattedDate}`, 115, 68);

  // Line Items Table
  const formattedAmount = `Rs. ${amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  
  autoTable(doc, {
    startY: 84,
    margin: { left: 14, right: 14 },
    head: [["Payment Description", "SAC Code", "Amount (INR)"]],
    body: [
      [
        `${purpose}\nSettlement Rail: The Federal Bank Ltd. 3D-Secure gateway`,
        "9992",
        formattedAmount,
      ],
      [
        "Grand Total Paid (INR)",
        "",
        formattedAmount,
      ],
    ],
    theme: "grid",
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [51, 65, 85],
      fontStyle: "bold",
      fontSize: 9,
      lineWidth: 0.2,
      lineColor: [203, 213, 225],
    },
    bodyStyles: {
      fontSize: 9,
      textColor: [15, 23, 42],
      lineWidth: 0.2,
      lineColor: [226, 232, 240],
    },
    columnStyles: {
      0: { cellWidth: 110 },
      1: { cellWidth: 32, halign: "center" },
      2: { cellWidth: 40, halign: "right", fontStyle: "bold" },
    },
    didParseCell: (data) => {
      if (data.row.index === 1) {
        data.cell.styles.fillColor = [253, 248, 236]; // Pale gold highlight
        data.cell.styles.fontStyle = "bold";
        data.cell.styles.textColor = [13, 13, 13];
      }
    },
  });

  // Footer / Compliance Note
  const lastY = (doc as any).lastAutoTable?.finalY || 130;
  const footerY = lastY + 16;

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.line(14, footerY, 196, footerY);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text("This is an official computer-generated, digitally authenticated tax payment receipt.", 14, footerY + 6);
  doc.text("In accordance with Section 10A of the IT Act, 2000, no physical signature is required.", 14, footerY + 10);
  doc.text("ScholarVault Research & Innovation · support@scholarvault.in", 196, footerY + 6, { align: "right" });
  doc.text("Authorized Electronic Receipt Rail", 196, footerY + 10, { align: "right" });

  return Buffer.from(doc.output("arraybuffer"));
}
