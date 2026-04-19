export interface DemoCitizen {
  digital_id: string;
  pin: string;
  full_name: string;
  operator: string;
}

export const DEMO_CITIZENS: DemoCitizen[] = [
  {
    digital_id: 'EH-DEMO01',
    pin: '0000',
    full_name: 'Demo User Hackathon',
    operator: 'Orange',
  },
  {
    digital_id: 'EH-123456',
    pin: '1234',
    full_name: 'Fatma Ben Ali',
    operator: 'Tunisie Télécom',
  },
  {
    digital_id: 'EH-789012',
    pin: '5678',
    full_name: 'Mohamed Trabelsi',
    operator: 'Ooredoo',
  },
];
