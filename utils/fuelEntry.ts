// Prévia do abastecimento enquanto a pessoa digita ("Abasteci").
// Método cheio a cheio: km rodados desde o abastecimento anterior com KM informado,
// divididos pelos litros deste abastecimento. Mesmo critério da Frota.

export interface FuelLike { vehicle_id?: string | null; odometer_km?: number | null; liters?: number | null; category?: string; }

export interface FuelPreview {
  pricePerLiter: number | null;
  kmSinceLast: number | null;
  kmPerLiter: number | null;
  costPerKm: number | null;
  previousKm: number | null;
}

export const previousFillKm = (expenses: FuelLike[], vehicleId: string, km: number) => {
  const prior = expenses
    .filter(e => e.category === 'FUEL' && e.vehicle_id === vehicleId && e.odometer_km != null && (e.odometer_km as number) < km)
    .map(e => e.odometer_km as number);
  return prior.length ? Math.max(...prior) : null;
};

export const previewFuel = (p: { expenses: FuelLike[]; vehicleId?: string; km?: number; liters?: number; value?: number }): FuelPreview => {
  const liters = p.liters && p.liters > 0 ? p.liters : null;
  const value = p.value && p.value > 0 ? p.value : null;
  const pricePerLiter = liters && value ? value / liters : null;
  let kmSinceLast: number | null = null;
  let previousKm: number | null = null;
  if (p.vehicleId && p.km && p.km > 0) {
    previousKm = previousFillKm(p.expenses, p.vehicleId, p.km);
    if (previousKm != null) kmSinceLast = p.km - previousKm;
  }
  const kmPerLiter = kmSinceLast && liters ? kmSinceLast / liters : null;
  const costPerKm = kmSinceLast && value ? value / kmSinceLast : null;
  return { pricePerLiter, kmSinceLast, kmPerLiter, costPerKm, previousKm };
};
