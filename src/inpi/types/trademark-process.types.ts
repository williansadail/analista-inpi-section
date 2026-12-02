interface TrademarkPublicationBase {
  rpi: string;
  date: string;
  complement: string;
}

export type TrademarkPublication = TrademarkPublicationBase &
  (
    | { dispatchCode: string; dispatchDescription?: string }
    | { dispatchCode?: never; dispatchDescription: string }
  );

export interface TrademarkClass {
  code: string;
  system: 'national' | 'nice';
  edition?: string;
  status?: string;
  specifications: string[];
}

export interface TrademarkPetition {
  protocolNumber: string;
  date: string;
  service: string;
  client: string;
}

export interface TrademarkProcessDetail {
  processNumber: string;
  mark: string;
  status: string;
  presentation: string;
  nature: string;
  holder: string;
  filingDate: string;
  concessionDate?: string;
  validityDate?: string;
  representative?: string;
  classes: TrademarkClass[];
  petitions: TrademarkPetition[];
  publications: TrademarkPublication[];
}
