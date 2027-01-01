import path from "node:path";
import PDFDocument from "pdfkit";
import { formatEuros } from "@/lib/money";

const FONT_DIR = path.join(process.cwd(), "assets", "fonts");
const FONTS = {
  light: "HankenGrotesk-Light.ttf",
  regular: "HankenGrotesk-Regular.ttf",
  semibold: "HankenGrotesk-SemiBold.ttf",
  bold: "HankenGrotesk-Bold.ttf",
} as const;

const BLACK = "#000000";
const GREY = "#666666";
const STRIPE = "#f8f8f8";

const LEFT = 62;
const RIGHT = 533;
const WIDTH = RIGHT - LEFT;
const FOOTER_TOP = 762;
const CONTENT_BOTTOM = FOOTER_TOP - 24;

const COLUMNS = {
  number: { x: LEFT + 16, width: 28 },
  description: { x: LEFT + 62, width: 188 },
  price: { x: LEFT + 254, width: 80 },
  quantity: { x: LEFT + 338, width: 38 },
  total: { x: LEFT + 380, width: 77 },
};

export type DocumentPdfWorkshop = {
  name: string;
  nif: string | null;
  address: string | null;
  postalCode: string | null;
  city: string | null;
  phone: string | null;
  email: string | null;
};

export type DocumentPdfLine = {
  description: string;
  details: string;
  priceCents: number;
  quantity: string | number;
  netCents: number;
};

export type DocumentPdfSection = {
  title: string;
  lines: string[];
};

type TextStyle = {
  font?: keyof typeof FONTS;
  size?: number;
  color?: string;
  width?: number;
  align?: "left" | "center" | "right";
  spacing?: number;
  oblique?: boolean;
  singleLine?: boolean;
};

/** IVA separado por taxa, pela ordem em que as taxas aparecem nas linhas. */
export function vatByRate(
  lines: Array<{ vat_rate: string | number; vat_cents: number }>,
) {
  const totals = new Map<number, number>();
  for (const line of lines) {
    const rate = Number(line.vat_rate);
    totals.set(rate, (totals.get(rate) ?? 0) + line.vat_cents);
  }
  return [...totals].map(([rate, cents]) => ({ rate, cents }));
}

export function longDocumentDate(value: Date | string, timeZone = "UTC") {
  const date =
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.slice(0, 10)) &&
    value.length <= 10
      ? new Date(`${value.slice(0, 10)}T12:00:00Z`)
      : value instanceof Date
        ? value
        : new Date(value);
  return new Intl.DateTimeFormat("pt-PT", {
    dateStyle: "long",
    timeZone,
  }).format(date);
}

function quantityLabel(value: string | number) {
  return Number(value).toLocaleString("pt-PT");
}

/** Documento da oficina com o mesmo cabeçalho, tabela e totais do orçamento. */
export async function buildWorkshopDocumentPdf(input: {
  workshop: DocumentPdfWorkshop;
  logo?: Buffer | null;
  title: string;
  infoTitle: string;
  statusLabel: string;
  dateText: string;
  subtitle?: string | null;
  customerName: string;
  customerLines: string[];
  documentNumber: string;
  lines: DocumentPdfLine[];
  netCents: number;
  vatLines: Array<{ rate: number; cents: number }>;
  totalCents: number;
  notes?: string | null;
  extraNotes?: Array<{ title: string; text: string }>;
  sections?: DocumentPdfSection[];
}) {
  const { workshop } = input;
  const doc = new PDFDocument({
    margin: 0,
    size: "A4",
    bufferPages: true,
    font: path.join(FONT_DIR, FONTS.regular),
    info: { Title: input.infoTitle, Author: workshop.name },
  });
  for (const [name, file] of Object.entries(FONTS)) {
    doc.registerFont(name, path.join(FONT_DIR, file));
  }

  const chunks: Buffer[] = [];
  doc.on("data", (chunk) => {
    chunks.push(chunk as Buffer);
  });
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  function apply(style: TextStyle) {
    doc
      .font(style.font ?? "regular")
      .fontSize(style.size ?? 9)
      .fillColor(style.color ?? BLACK);
    return {
      width: style.width ?? WIDTH,
      align: style.align,
      characterSpacing: style.spacing,
      oblique: style.oblique,
      ...(style.singleLine
        ? { height: (style.size ?? 9) * 1.2, ellipsis: true }
        : {}),
    };
  }
  function write(text: string, x: number, y: number, style: TextStyle = {}) {
    doc.text(text, x, y, apply(style));
  }
  function measure(text: string, style: TextStyle = {}) {
    return doc.heightOfString(text, apply(style));
  }

  // Logotipo da oficina ou, sem ele, o nome numa caixa preta; à direita o estado
  if (input.logo) {
    doc.image(input.logo, LEFT, 39, { fit: [200, 60], valign: "center" });
  } else {
    const brand = workshop.name.toUpperCase();
    doc.font("light").fontSize(9);
    const brandWidth = Math.min(
      doc.widthOfString(brand, { characterSpacing: 2 }) + 28,
      WIDTH - 140,
    );
    doc.rect(LEFT, 56, brandWidth, 26).fill(BLACK);
    write(brand, LEFT + 14, 63.5, {
      font: "light",
      color: "#ffffff",
      spacing: 2,
      width: brandWidth - 14,
      singleLine: true,
    });
  }
  write(input.statusLabel.toUpperCase(), RIGHT - 130, 63.5, {
    font: "semibold",
    size: 8.5,
    spacing: 2,
    oblique: true,
    width: 128.5,
    align: "right",
  });

  const titleMaxWidth = 198;
  let titleSize = 34;
  doc.font("bold").fontSize(titleSize);
  while (
    titleSize > 22 &&
    doc.widthOfString(input.title, { characterSpacing: -1.2 }) > titleMaxWidth
  ) {
    titleSize -= 1;
    doc.fontSize(titleSize);
  }
  write(input.title, LEFT - 1, 150, {
    font: "bold",
    size: titleSize,
    spacing: -1.2,
    width: titleMaxWidth,
    singleLine: true,
  });
  write(input.dateText, LEFT + 200, 160, {
    font: "bold",
    size: 15,
    width: WIDTH - 200,
    align: "right",
  });
  if (input.subtitle) {
    write(input.subtitle, LEFT + 200, 181, {
      color: GREY,
      width: WIDTH - 200,
      align: "right",
    });
  }

  // Cliente e veículo à esquerda, número à direita
  let y = 242;
  write(input.customerName, LEFT, y, { font: "bold", size: 11, width: 280 });
  y += measure(input.customerName, { font: "bold", size: 11, width: 280 }) + 3;
  for (const text of input.customerLines) {
    if (!text) continue;
    write(text, LEFT, y, { width: 280 });
    y += measure(text, { width: 280 }) + 3;
  }
  write(`nº ${input.documentNumber}`, LEFT + 281, 251, {
    font: "light",
    size: 22,
    width: WIDTH - 281,
    align: "right",
  });
  y = Math.max(y + 18, 312);

  function tableHeader() {
    doc.rect(LEFT, y, WIDTH, 28).fill(BLACK);
    const style: TextStyle = { font: "light", color: "#ffffff" };
    const top = y + 8;
    write("Nº", COLUMNS.number.x, top, { ...style, ...COLUMNS.number });
    write("Descrição", COLUMNS.description.x, top, {
      ...style,
      ...COLUMNS.description,
    });
    write("Preço", COLUMNS.price.x, top, {
      ...style,
      width: COLUMNS.price.width,
      align: "right",
    });
    write("Qt.", COLUMNS.quantity.x, top, {
      ...style,
      width: COLUMNS.quantity.width,
      align: "center",
    });
    write("Total", COLUMNS.total.x, top, {
      ...style,
      width: COLUMNS.total.width,
      align: "right",
    });
    y += 28;
  }
  function newPage() {
    doc.addPage();
    y = 56;
  }
  function reserve(height: number) {
    if (y + height > CONTENT_BOTTOM) {
      newPage();
    }
  }

  tableHeader();
  input.lines.forEach((line, index) => {
    const details = line.details;
    const detailStyle: TextStyle = {
      size: 7.5,
      color: GREY,
      width: COLUMNS.description.width,
    };
    const titleHeight = measure(line.description, {
      width: COLUMNS.description.width,
    });
    const textHeight =
      titleHeight + (details ? measure(details, detailStyle) + 3 : 0);
    const rowHeight = Math.max(52, textHeight + 26);
    if (y + rowHeight > CONTENT_BOTTOM) {
      newPage();
      tableHeader();
    }

    if (index % 2 === 0) {
      doc.rect(LEFT, y, WIDTH, rowHeight).fill(STRIPE);
    }
    const textTop = y + (rowHeight - textHeight) / 2;
    const middle = y + (rowHeight - 11.7) / 2;
    write(String(index + 1), COLUMNS.number.x, middle, {
      font: "bold",
      width: COLUMNS.number.width,
    });
    write(line.description, COLUMNS.description.x, textTop, {
      width: COLUMNS.description.width,
    });
    if (details) {
      write(
        details,
        COLUMNS.description.x,
        textTop + titleHeight + 3,
        detailStyle,
      );
    }
    write(formatEuros(line.priceCents), COLUMNS.price.x, middle, {
      font: "bold",
      width: COLUMNS.price.width,
      align: "right",
    });
    write(quantityLabel(line.quantity), COLUMNS.quantity.x, middle, {
      width: COLUMNS.quantity.width,
      align: "center",
    });
    write(formatEuros(line.netCents), COLUMNS.total.x, middle, {
      font: "bold",
      width: COLUMNS.total.width,
      align: "right",
    });
    y += rowHeight;
  });

  for (const section of input.sections ?? []) {
    if (section.lines.length === 0) continue;
    reserve(32);
    y += 16;
    write(section.title, LEFT, y, { font: "bold" });
    y += 14;
    for (const line of section.lines) {
      const height = measure(line, { color: GREY, width: WIDTH });
      reserve(height);
      write(line, LEFT, y, { color: GREY, width: WIDTH });
      y += height + 3;
    }
  }

  // Totais: os preços da tabela são sem IVA
  const summary = [
    { label: "Total sem IVA", cents: input.netCents },
    ...input.vatLines.map(({ rate, cents }) => ({
      label: `IVA ${rate.toLocaleString("pt-PT")}%`,
      cents,
    })),
  ];
  reserve(summary.length * 18 + 48);
  y += 10;
  for (const item of summary) {
    write(item.label, COLUMNS.price.x - 60, y, {
      color: GREY,
      width: 176,
      align: "right",
    });
    write(formatEuros(item.cents), COLUMNS.total.x, y, {
      width: COLUMNS.total.width,
      align: "right",
    });
    y += 18;
  }
  y += 2;
  const boxLeft = COLUMNS.quantity.x - 20;
  doc.rect(boxLeft, y, RIGHT - boxLeft, 30).fill(BLACK);
  write("Total", boxLeft + 14, y + 9, {
    font: "light",
    color: "#ffffff",
    width: 40,
  });
  write(formatEuros(input.totalCents), boxLeft + 54, y + 7.5, {
    font: "bold",
    size: 11,
    color: "#ffffff",
    width: COLUMNS.total.x + COLUMNS.total.width - boxLeft - 54,
    align: "right",
  });
  y += 30;

  const noteBlocks = [
    ...(input.notes ? [{ title: "Observações", text: input.notes }] : []),
    ...(input.extraNotes ?? []),
  ];
  for (const [index, block] of noteBlocks.entries()) {
    const style: TextStyle = { color: GREY, width: 330 };
    const paragraphs = block.text.split(/\r?\n/);
    const firstHeight = measure(paragraphs[0] || " ", style);
    reserve((index === 0 ? 28 : 18) + 15 + firstHeight);
    y += index === 0 ? 28 : 18;
    write(block.title, LEFT, y, { font: "bold" });
    y += 15;
    for (const paragraph of paragraphs) {
      const height = measure(paragraph || " ", style);
      reserve(height);
      write(paragraph || " ", LEFT, y, style);
      y += height + 2;
    }
  }

  // Rodapé em todas as páginas
  const place = [workshop.postalCode, workshop.city].filter(Boolean).join(" ");
  const location = [workshop.address, place].filter(Boolean).join(", ");
  // Com o logotipo no topo, o nome por extenso passa para o rodapé.
  const address = input.logo
    ? [workshop.name, location].filter(Boolean).join(" · ")
    : location || workshop.name;
  const contacts = [
    workshop.phone,
    workshop.email,
    workshop.nif ? `NIF ${workshop.nif}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const pages = doc.bufferedPageRange();
  for (let index = 0; index < pages.count; index += 1) {
    doc.switchToPage(pages.start + index);
    write(address, LEFT, FOOTER_TOP, {
      font: "bold",
      width: WIDTH - 60,
      singleLine: true,
    });
    if (contacts) {
      write(contacts, LEFT, FOOTER_TOP + 13, {
        width: WIDTH - 60,
        singleLine: true,
      });
    }
    write(
      "Documento interno da oficina. Não constitui fatura nem documento fiscal.",
      LEFT,
      FOOTER_TOP + (contacts ? 28 : 15),
      { size: 7.5, color: GREY, width: WIDTH - 60 },
    );
    if (pages.count > 1) {
      write(`${index + 1} / ${pages.count}`, RIGHT - 50, FOOTER_TOP, {
        color: GREY,
        width: 50,
        align: "right",
      });
    }
  }
  doc.end();

  return done;
}
