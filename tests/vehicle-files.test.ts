import { describe, expect, it } from "vitest";
import { inspectVehicleFile } from "@/lib/vehicle-files";

describe("ficheiros da viatura", () => {
  it("aceita um PDF pelo conteúdo", async () => {
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n");
    await expect(inspectVehicleFile(pdf)).resolves.toMatchObject({
      mimeType: "application/pdf",
    });
  });

  it("recusa um PDF como foto principal", async () => {
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n");
    await expect(inspectVehicleFile(pdf, { imagesOnly: true })).rejects.toThrow(
      "foto principal",
    );
  });

  it("recusa um ficheiro que não é imagem nem PDF", async () => {
    await expect(inspectVehicleFile(Buffer.from("nao-e-ficheiro"))).rejects.toThrow(
      "JPEG, PNG ou WebP",
    );
  });
});
