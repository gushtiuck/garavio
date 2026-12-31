export type RecognitionPlate = {
  plate: string;
  normalized: string;
  coerced: boolean;
  confidence: number;
};

export type RecognitionResult = {
  provider: string;
  available: boolean;
  text: string;
  plates: RecognitionPlate[];
  vins: string[];
  confidence: number | null;
  error: string | null;
};

export type VehicleDataLookupResult = {
  provider: string;
  available: boolean;
  status: "encontrado" | "nao_encontrado" | "indisponivel";
  fields: Record<string, string | number | null>;
  message: string;
};

export interface VehicleRecognitionProvider {
  id: string;
  recognize(image: Buffer, mimeType: string): Promise<RecognitionResult>;
}

export interface VehicleDataProvider {
  id: string;
  isAvailable(): boolean;
  lookupByPlate(plate: string): Promise<VehicleDataLookupResult>;
  lookupByVIN(vin: string): Promise<VehicleDataLookupResult>;
  getVehicleDetails(externalId: string): Promise<VehicleDataLookupResult>;
  getCompatibleParts(externalId: string): Promise<VehicleDataLookupResult>;
}

const UNAVAILABLE_MESSAGE =
  "A consulta externa de matrícula ou VIN não está disponível: não existe fornecedor contratado. Os dados técnicos têm de ser confirmados pelo operador.";

export class UnavailableVehicleDataProvider implements VehicleDataProvider {
  id = "nenhum";

  isAvailable() {
    return false;
  }

  private unavailable(): VehicleDataLookupResult {
    return {
      provider: this.id,
      available: false,
      status: "indisponivel",
      fields: {},
      message: UNAVAILABLE_MESSAGE,
    };
  }

  lookupByPlate() {
    return Promise.resolve(this.unavailable());
  }

  lookupByVIN() {
    return Promise.resolve(this.unavailable());
  }

  getVehicleDetails() {
    return Promise.resolve(this.unavailable());
  }

  getCompatibleParts() {
    return Promise.resolve(this.unavailable());
  }
}

export function getVehicleDataProvider(): VehicleDataProvider {
  return new UnavailableVehicleDataProvider();
}

export function externalLookupUnavailableMessage() {
  return UNAVAILABLE_MESSAGE;
}
