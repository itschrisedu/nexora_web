export interface ClienteReputacion {
  tipo: 'VIP' | 'CONFIABLE' | 'REGULAR' | 'RIESGO' | 'MOROSO';
  label: string;
  badgeClass: string;
  icon: string;
  descripcion: string;
  colorTexto: string;
}

export function getClienteReputacion(c: {
  score?: number;
  scoringCredito?: number;
  nivelCredito?: string;
  totalCompras?: number;
  comprasSinAtraso?: number;
  atrasoConsecutivo?: number;
  activo?: boolean;
} | null | undefined): ClienteReputacion {
  if (!c) {
    return {
      tipo: 'REGULAR',
      label: 'Cliente Regular',
      badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
      icon: '👤',
      descripcion: 'Sin historial crediticio suficiente',
      colorTexto: 'text-amber-600 dark:text-amber-400',
    };
  }

  const score = Number(c.score ?? c.scoringCredito ?? 0);
  const totalCompras = Number(c.totalCompras ?? 0);
  const atrasos = Number(c.atrasoConsecutivo ?? 0);
  const nivel = c.nivelCredito || 'SIN_CREDITO';
  const activo = c.activo !== false;

  // 1. Moroso / Bloqueado / Alto riesgo
  if (!activo || atrasos >= 2 || (score > 0 && score < 40)) {
    return {
      tipo: 'MOROSO',
      label: 'Moroso / Alto Riesgo',
      badgeClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30 font-extrabold shadow-2xs',
      icon: '🚨',
      descripcion: atrasos > 0 ? `${atrasos} pagos atrasados consecutivos` : 'Score crediticio en nivel crítico',
      colorTexto: 'text-rose-600 dark:text-rose-400',
    };
  }

  // 2. Con atrasos / Riesgo moderado
  if (atrasos === 1 || (score > 0 && score < 65)) {
    return {
      tipo: 'RIESGO',
      label: 'Riesgo / Con Atrasos',
      badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 font-bold shadow-2xs',
      icon: '⚠️',
      descripcion: 'Presenta atraso reciente en pagos',
      colorTexto: 'text-amber-600 dark:text-amber-400',
    };
  }

  // 3. Cliente VIP / Excelente (acorde a Nivel 3/4 o Score >= 90 con crédito activo)
  if (nivel === 'NIVEL_3' || nivel === 'NIVEL_4' || (nivel !== 'SIN_CREDITO' && score >= 90)) {
    return {
      tipo: 'VIP',
      label: 'Cliente VIP / Excelente',
      badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 font-extrabold shadow-2xs',
      icon: '⭐',
      descripcion:
        totalCompras > 0
          ? `${totalCompras} compras realizadas • Crédito preferencial`
          : 'Crédito preferencial habilitado',
      colorTexto: 'text-emerald-600 dark:text-emerald-400',
    };
  }

  // 4. Buen Cliente / Confiable (acorde a Nivel 1/2 o Score >= 77.5 con crédito activo)
  if (nivel === 'NIVEL_1' || nivel === 'NIVEL_2' || (nivel !== 'SIN_CREDITO' && score >= 77.5)) {
    return {
      tipo: 'CONFIABLE',
      label: 'Buen Cliente / Confiable',
      badgeClass: 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30 font-bold shadow-2xs',
      icon: '🟢',
      descripcion:
        totalCompras > 0
          ? `${totalCompras} compras • Historial positivo y cumplido`
          : 'Línea de crédito inicial habilitada',
      colorTexto: 'text-teal-600 dark:text-teal-400',
    };
  }

  // 5. Cliente Nuevo / Regular (SIN_CREDITO sin atrasos: nuevo o acumulando compras hacia Nivel 1)
  return {
    tipo: 'REGULAR',
    label: totalCompras > 0 ? 'Cliente Regular' : 'Cliente Nuevo / Regular',
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 font-semibold shadow-2xs',
    icon: '👤',
    descripcion:
      totalCompras > 0
        ? `${totalCompras} ${totalCompras === 1 ? 'compra al día' : 'compras al día'} (acumulando para Nivel 1)`
        : 'Cliente nuevo en la plataforma',
    colorTexto: 'text-amber-600 dark:text-amber-400',
  };
}
