export interface AlexaDevice {
  serialNumber: string;
  name: string;
  family: string;
  online: boolean;
}

export interface AlexaOverview {
  defaultDevice: string;
  devices: AlexaDevice[];
}
