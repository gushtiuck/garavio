import path from "node:path";
import PDFDocument from "pdfkit";
import { formatEuros } from "@/lib/money";
import { quoteStatusLabel } from "@/lib/quotes";
import { formatIsoDatePt } from "@/lib/workshop-time";
import type { QuoteLineRecord, QuoteRecord } from "@/modules/quotes/repo";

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

export type QuotePdfWorkshop = {
  name: string;
  nif: string | null;
  address: string | null;
  postalCode: string | null;
  city: string | null;
  phone: string | null;
  email: string | null;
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

function longDate(isoDate: string) {
  return new Intl.DateTimeFormat("pt-PT", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(`${isoDate.slice(0, 10)}T12:00:00Z`));
}

/** IVA separado por taxa, pela ordem em que as taxas aparecem nas linhas. */
export function vatByRate(
  lines: Array<Pick<QuoteLineRecord, "vat_rate" | "vat_cents">>,
) {
  const totals = new Map<number, number>();
  for (const line of lines) {
    const rate = Number(line.vat_rate);
    totals.set(rate, (totals.get(rate) ?? 0) + line.vat_cents);
  }
  return [...totals].map(([rate, cents]) => ({ rate, cents }));
}

function lineDetails(line: QuoteLineRecord) {
  const details = [];
  if (line.estimated_minutes > 0) {
    details.push(`${line.estimated_minutes} min`);
  }
  if (line.parts_cents > 0 || line.parts_description) {
    details.push(`Mão de obra ${formatEuros(line.labor_cents)}`);
    details.push(
      `Peças ${formatEuros(line.parts_cents)}${
        line.parts_description ? ` (${line.parts_description})` : ""
      }`,
    );
  }
  if (line.discount_cents > 0) {
    details.push(`Desconto ${formatEuros(line.discount_cents)}`);
  }
  return details.join(" · ");
}

export async function buildQuotePdf(input: {
  workshop: QuotePdfWorkshop;
  quote: QuoteRecord;
  customerName: string;
  customerNif: string | null;
  plate: string;
  vehicleLabel: string;
  lines: QuoteLineRecord[];
}) {
  const { workshop, quote } = input;
  const doc = new PDFDocument({
    margin: 0,
    size: "A4",
    bufferPages: true,
    font: path.join(FONT_DIR, FONTS.regular),
    info: { Title: `Orçamento ${quote.number}`, Author: workshop.name },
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

  // Oficina numa caixa preta e estado do orçamento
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
  write(quoteStatusLabel(quote.status).toUpperCase(), RIGHT - 130, 63.5, {
    font: "semibold",
    size: 8.5,
    spacing: 2,
    oblique: true,
    width: 128.5,
    align: "right",
  });

  write("Orçamento", LEFT - 1, 150, { font: "bold", size: 34, spacing: -1.2 });
  write(longDate(String(quote.quote_date)), LEFT + 200, 160, {
    font: "bold",
    size: 15,
    width: WIDTH - 200,
    align: "right",
  });
  write(
    `Válido até ${formatIsoDatePt(String(quote.valid_until))}`,
    LEFT + 200,
    181,
    {
      color: GREY,
      width: WIDTH - 200,
      align: "right",
    },
  );

  // Cliente e veículo à esquerda, número à direita
  let y = 242;
  write(input.customerName, LEFT, y, { font: "bold", size: 11, width: 280 });
  y += measure(input.customerName, { font: "bold", size: 11, width: 280 }) + 3;
  const vehicle = [input.plate, input.vehicleLabel].filter(Boolean).join(" · ");
  for (const text of [
    input.customerNif ? `NIF ${input.customerNif}` : "",
    vehicle,
  ]) {
    if (!text) continue;
    write(text, LEFT, y, { width: 280 });
    y += measure(text, { width: 280 }) + 3;
  }
  write(`nº ${quote.number}`, LEFT + 281, 251, {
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
    const details = lineDetails(line);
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
    write(
      formatEuros(line.labor_cents + line.parts_cents),
      COLUMNS.price.x,
      middle,
      {
        font: "bold",
        width: COLUMNS.price.width,
        align: "right",
      },
    );
    write(
      Number(line.quantity).toLocaleString("pt-PT"),
      COLUMNS.quantity.x,
      middle,
      { width: COLUMNS.quantity.width, align: "center" },
    );
    write(formatEuros(line.net_cents), COLUMNS.total.x, middle, {
      font: "bold",
      width: COLUMNS.total.width,
      align: "right",
    });
    y += rowHeight;
  });

  // Totais: os preços da tabela são sem IVA
  const summary = [
    { label: "Total sem IVA", cents: quote.net_cents },
    ...vatByRate(input.lines).map(({ rate, cents }) => ({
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
  write(formatEuros(quote.total_cents), boxLeft + 54, y + 7.5, {
    font: "bold",
    size: 11,
    color: "#ffffff",
    width: COLUMNS.total.x + COLUMNS.total.width - boxLeft - 54,
    align: "right",
  });
  y += 30;

  if (quote.notes) {
    const style: TextStyle = { color: GREY, width: 330 };
    reserve(40);
    y += 28;
    write("Observações", LEFT, y, { font: "bold" });
    y += 15;
    for (const paragraph of quote.notes.split(/\r?\n/)) {
      const height = measure(paragraph || " ", style);
      reserve(height);
      write(paragraph || " ", LEFT, y, style);
      y += height + 2;
    }
  }

  // Rodapé em todas as páginas
  const place = [workshop.postalCode, workshop.city].filter(Boolean).join(" ");
  const address =
    [workshop.address, place].filter(Boolean).join(", ") || workshop.name;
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
