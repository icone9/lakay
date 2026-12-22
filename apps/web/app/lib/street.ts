/** What the website's street map draws: a place, its colour and icon, and a line of text. */
export type StreetPin = { id: string; lat: number; lng: number; color: string; icon: 'trash' | 'users' | 'check' | 'recycle'; label: string };
export type Bounds = { minLat: number; maxLat: number; minLng: number; maxLng: number };
