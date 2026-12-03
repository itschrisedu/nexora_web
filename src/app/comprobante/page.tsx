'use client';

import React, { Suspense, useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  FileCheck,
  Download,
  Printer,
  ShieldCheck,
  CheckCircle2,
  Calendar,
  User,
  CreditCard,
  Building2,
  Phone,
  MapPin,
  ExternalLink,
  Receipt,
  Truck,
  Package,
} from 'lucide-react';
import { decodificarPayload } from '@/services/comprobante-url.service';
import {
  descargarComprobanteAbonoPdf,
  ComprobanteAbonoPdfData,
} from '@/services/pdf-abono.service';
import {
  generarFacturaPdfDoc,
  descargarOrdenCompraPdf,
  descargarPedidoClientePdf,
  descargarTicketPosPdf,
  FacturaPdfData,
  OrdenCompraPdfData,
  PedidoClientePdfData,
  TicketPosPdfData,
  limpiarObservacionesOrden,
} from '@/services/pdf-factura.service';
import { descargarHistorialPdf } from '@/services/pdf-historial.service';
import { formatearNombreSerie } from '@/utils/text-formatters';

function getApiUrl(): string {
  const raw = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
  return raw.endsWith('/api') ? raw : `${raw.replace(/\/+$/, '')}/api`;
}

function ComprobanteContent() {
  const searchParams = useSearchParams();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let rawData = searchParams ? searchParams.get('d') : null;
    let docId = searchParams ? (searchParams.get('id') || searchParams.get('num') || searchParams.get('recibo')) : null;
    let tokenCorto = searchParams ? searchParams.get('t') : null;

    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      if (!rawData) rawData = urlParams.get('d');
      if (!docId) docId = urlParams.get('id') || urlParams.get('num') || urlParams.get('recibo');
      if (!tokenCorto) tokenCorto = urlParams.get('t');

      if (!rawData && !docId && !tokenCorto && window.location.hash) {
        const hashQuery = window.location.hash.includes('?') ? window.location.hash.split('?')[1] : '';
        if (hashQuery) {
          const hashParams = new URLSearchParams(hashQuery);
          if (!rawData) rawData = hashParams.get('d');
          if (!docId) docId = hashParams.get('id') || hashParams.get('num') || hashParams.get('recibo');
          if (!tokenCorto) tokenCorto = hashParams.get('t');
        }
      }
    }

    // 1. Si tenemos un TOKEN ultra-corto (ej. ?t=a7Bx9kQ2)
    if (tokenCorto) {
      const fetchByToken = async () => {
        try {
          const apiUrl = getApiUrl();
          const res = await fetch(`${apiUrl}/catalogo/comprobante/${encodeURIComponent(tokenCorto!.trim())}`);
          if (res.ok) {
            const resultData = await res.json();
            if (resultData) {
              setData(resultData);
              setError(null);
              setLoading(false);
              return;
            }
          }
        } catch (e) {
          console.warn('Error al consultar comprobante por token:', e);
        }
        setError('El enlace del comprobante no es valido o ha expirado. Solicite un nuevo enlace.');
        setLoading(false);
      };
      fetchByToken();
      return;
    }

    // 2. Si tenemos un ID directo ultra-corto (ej. REC-202609-5139 o PED-0001)
    if (docId) {
      const fetchById = async () => {
        try {
          const apiUrl = getApiUrl();
          const cleanId = String(docId).trim();
          
          let endpoint = 'abono-publico';
          if (cleanId.toUpperCase().startsWith('OC') || cleanId.toUpperCase().startsWith('ORD')) {
            endpoint = 'orden-publica';
          } else if (cleanId.toUpperCase().startsWith('PED') || cleanId.toUpperCase().startsWith('#')) {
            endpoint = 'pedido-publico';
          }

          let res = await fetch(`${apiUrl}/catalogo/${endpoint}/${encodeURIComponent(cleanId)}`);
          if (!res.ok && endpoint !== 'abono-publico') {
            // Intentar abono como fallback
            res = await fetch(`${apiUrl}/catalogo/abono-publico/${encodeURIComponent(cleanId)}`);
          }

          if (res.ok) {
            const resultData = await res.json();
            if (resultData) {
              setData(resultData);
              setError(null);
              setLoading(false);
              return;
            }
          }
        } catch (e) {
          console.warn('Error al consultar comprobante por ID:', e);
        }

        // Si fallo por ID y no hay rawData
        if (!rawData) {
          setError('No se pudo encontrar el comprobante solicitado con el codigo provisto.');
          setLoading(false);
        }
      };

      fetchById();
      if (!rawData) return;
    }

    // 2. Si viene un payload en base64
    if (rawData) {
      try {
        const decoded = decodificarPayload(rawData);
        if (!decoded) {
          setError('El enlace de comprobante no es válido o ha sido modificado.');
        } else if (Array.isArray(decoded)) {
          // Formato Array Ultracompacto
          const tipo = decoded[0];
          let normalized: any = null;

          if (tipo === 'A') {
            normalized = {
              t: 'ABONO',
              num: decoded[1] || 'REC',
              f: decoded[2] || '',
              h: decoded[3] || '',
              fp: decoded[4] || 'EFECTIVO',
              c_nom: decoded[5] || 'Cliente',
              m_ant: Number(decoded[6] || 0),
              m_abo: Number(decoded[7] || 0),
              m_res: Number(decoded[8] || 0),
              e_nom: decoded[9] || 'NEXORA',
              c_id: decoded[10] || '',
            };
          } else if (tipo === 'P') {
            normalized = {
              t: 'PEDIDO',
              num: decoded[1] || 'PED',
              f: decoded[2] || '',
              c_nom: decoded[3] || 'Cliente',
              pares: Number(decoded[4] || 0),
              tot: Number(decoded[5] || 0),
              ad: Number(decoded[6] || 0),
              sal: Number(decoded[7] || 0),
              e_nom: decoded[8] || 'NEXORA',
              lineas: (decoded[9] || []).map((l: any) => Array.isArray(l) ? {
                m: l[0] || 'Calzado',
                col: l[1] || '',
                num: l[2] || '',
                qty: Number(l[3] || 1),
                u: Number(l[4] || 0),
                tot: Number(l[5] || 0),
              } : l),
            };
          } else if (tipo === 'O') {
            normalized = {
              t: 'ORDEN',
              num: decoded[1] || 'ORD',
              f: decoded[2] || '',
              p_nom: decoded[3] || 'Proveedor',
              pares: Number(decoded[4] || 0),
              tot: Number(decoded[5] || 0),
              e_nom: decoded[6] || 'NEXORA',
              lineas: (decoded[7] || []).map((l: any) => Array.isArray(l) ? {
                m: l[0] || 'Calzado',
                col: l[1] || '',
                num: l[2] || '',
                qty: Number(l[3] || 1),
                u: Number(l[4] || 0),
                tot: Number(l[5] || 0),
              } : l),
            };
          } else if (tipo === 'F') {
            normalized = {
              t: 'FACTURA',
              num: decoded[1] || 'FAC',
              f: decoded[2] || '',
              c_nom: decoded[3] || 'Cliente',
              c_id: decoded[4] || '',
              sub: Number(decoded[5] || 0),
              iva: Number(decoded[6] || 0),
              tot: Number(decoded[7] || 0),
              e_nom: decoded[8] || 'NEXORA',
              items: (decoded[9] || []).map((it: any) => Array.isArray(it) ? {
                d: it[0] || 'Calzado',
                c: Number(it[1] || 1),
                u: Number(it[2] || 0),
                t: Number(it[3] || 0),
              } : it),
            };
          }

          if (normalized) {
            setData(normalized);
            setError(null);
          } else {
            setError('Formato de comprobante no reconocido.');
          }
        } else if (decoded.t || decoded.num || decoded.n) {
          // Formato Objeto tradicional
          const normalized = {
            t: decoded.t === 'A' ? 'ABONO' : (decoded.t === 'P' ? 'PEDIDO' : (decoded.t === 'O' ? 'ORDEN' : decoded.t)),
            num: decoded.num || decoded.n || 'S/N',
            f: decoded.f || decoded.fecha || '',
            h: decoded.h || decoded.hora || '',
            fp: decoded.fp || decoded.formaPago || 'EFECTIVO',
            ref: decoded.ref || '',
            c_nom: decoded.c_nom || decoded.c || 'Cliente',
            c_id: decoded.c_id || decoded.id || '',
            c_tel: decoded.c_tel || decoded.tel || '',
            c_dir: decoded.c_dir || decoded.dir || '',
            m_ant: Array.isArray(decoded.m) ? decoded.m[0] : (decoded.m_ant || 0),
            m_abo: Array.isArray(decoded.m) ? decoded.m[1] : (decoded.m_abo || 0),
            m_res: Array.isArray(decoded.m) ? decoded.m[2] : (decoded.m_res || 0),
            e_nom: decoded.e_nom || decoded.e || 'NEXORA',
            e_ruc: decoded.e_ruc || decoded.ruc || '',
            e_dir: decoded.e_dir || '',
            e_tel: decoded.e_tel || '',
            items: decoded.items || decoded.i || [],
            lineas: (decoded.lineas || decoded.l || []).map((l: any) => Array.isArray(l) ? {
              m: l[0],
              col: l[1],
              num: l[2],
              qty: l[3],
              u: l[4],
              tot: l[5],
            } : l),
            pares: decoded.pares || decoded.p || 0,
            tot: decoded.tot || decoded.total || 0,
            sub: decoded.sub || 0,
            iva: decoded.iva || 0,
            obs: decoded.obs || decoded.not || '',
          };
          setData(normalized);
          setError(null);
        } else {
          setError('El enlace de comprobante no es válido.');
        }
      } catch (e) {
        setError('Error al decodificar el comprobante digital.');
      } finally {
        setLoading(false);
      }
    } else if (!docId) {
      setError('No se proporcionó información de comprobante en el enlace.');
      setLoading(false);
    }
  }, [searchParams]);

  // Cargar fotos reales y nítidas de los modelos desde el backend si se trata de una orden de compra o pedido de cliente
  useEffect(() => {
    if (!data || (data.t !== 'ORDEN' && data.t !== 'PEDIDO') || !data.num) return;

    const fetchOrderImages = async () => {
      try {
        const apiUrl = getApiUrl();
        const numClean = String(data.num).replace(/[^0-9]/g, '');
        const endpoint = data.t === 'ORDEN' ? 'orden-publica' : 'pedido-publico';
        const res = await fetch(`${apiUrl}/catalogo/${endpoint}/${encodeURIComponent(numClean || data.num)}`);
        if (res.ok) {
          const remoteOrder = await res.json();
          if (remoteOrder && remoteOrder.lineas && Array.isArray(remoteOrder.lineas)) {
            setData((prev: any) => {
              if (!prev || !prev.lineas) return prev;
              const updatedLineas = prev.lineas.map((line: any, idx: number) => {
                const matchRemote = remoteOrder.lineas.find(
                  (rl: any) => (rl.codigo && rl.codigo === line.c) || (rl.color === line.col && rl.modelo === line.m),
                ) || remoteOrder.lineas[idx];
                return {
                  ...line,
                  img: matchRemote?.imageUrl || line.img,
                };
              });
              return { ...prev, lineas: updatedLineas };
            });
          }
        }
      } catch (e) {
        // En caso de estar offline o sin conexión al backend, mantiene la información decodificada
      }
    };

    fetchOrderImages();
  }, [data?.t, data?.num]);

  const handleDescargarPdf = async () => {
    if (!data) return;

    if (data.t === 'ABONO') {
      const pdfData: ComprobanteAbonoPdfData = {
        emisor: {
          nombre: data.e_nom || 'Establecimiento Comercial',
          ruc: data.e_ruc || '',
          direccion: data.e_dir || '',
          telefono: data.e_tel || '',
        },
        cliente: {
          nombre: data.c_nom || 'Cliente',
          cedula: data.c_id || '9999999999',
          telefono: data.c_tel || '',
          direccion: data.c_dir || '',
        },
        comprobante: {
          numero: data.num || 'AB-0000',
          fecha: data.f || '',
          hora: data.h || '',
          formaPago: data.fp || 'Efectivo',
          referencia: data.ref || '',
          notas: data.not || '',
        },
        movimiento: {
          saldoAnterior: Number(data.m_ant || 0),
          montoAbonado: Number(data.m_abo || 0),
          saldoRestante: Number(data.m_res || 0),
          entregasHoy: Array.isArray(data.ent) ? data.ent : undefined,
          devolucionesHoy: Array.isArray(data.dev) ? data.dev : undefined,
        },
      };
      descargarComprobanteAbonoPdf(pdfData);
    } else if (data.t === 'FACTURA') {
      const pdfData: FacturaPdfData = {
        emisor: {
          nombre: data.e_nom || 'IVOR',
          ruc: data.e_ruc || '1805274790001',
          direccion: data.e_dir || 'LA DELICIA Y MIRABELES',
          telefono: data.e_tel || '',
          email: data.e_mail || '',
          obligadoContabilidad: data.e_ob === 'SI' || data.e_ob === true,
          ambiente: data.amb === '2' ? '2' : '1',
          establecimiento: data.e_est || '001',
          puntoEmision: data.e_pto || '001',
          regimen: data.reg || 'RÉGIMEN GENERAL',
        },
        comprador: {
          nombre: data.c_nom || 'Cliente',
          cedula: data.c_id || '9999999999',
          direccion: data.c_dir || 'Cevallos, Ecuador',
          telefono: data.c_tel || '',
          email: data.c_mail || '',
        },
        comprobante: {
          numero: data.num || '001-001-000000001',
          fecha: data.f || '',
          claveAcceso: data.aut || '',
          formaPago: data.fp || '01',
        },
        detalles: (data.items || []).map((it: any) => ({
          descripcion: it.d,
          cantidad: it.c,
          precioUnitario: it.u,
          tarifaIva: it.iva !== undefined ? it.iva : (Number(data.iva || 0) > 0 ? 15 : 0),
          subtotal: it.t,
        })),
        totales: {
          subtotal15: Number(data.sub15 !== undefined ? data.sub15 : (Number(data.iva || 0) > 0 ? data.sub : 0)),
          subtotal0: Number(data.sub0 !== undefined ? data.sub0 : (Number(data.iva || 0) > 0 ? 0 : data.sub)),
          descuento: Number(data.desc || 0),
          iva15: Number(data.iva || 0),
          total: Number(data.tot || 0),
        },
      };
      const doc = generarFacturaPdfDoc(pdfData);
      doc.save(`Factura_${data.num || 'Digital'}.pdf`);
    } else if (data.t === 'ORDEN') {
      const pdfData: OrdenCompraPdfData = {
        emisor: {
          nombre: data.e_nom || 'Gerencia de Compras',
          ruc: data.e_ruc || '1800000000001',
          direccion: data.e_dir || '',
          telefono: data.e_tel || '',
        },
        proveedor: {
          nombre: data.p_nom || 'Proveedor',
          ruc: data.p_ruc || '9999999999999',
          contacto: data.p_tel || '',
        },
        orden: {
          numero: data.num || 'OC-0000',
          fecha: data.f || '',
          estado: 'EMITIDA',
          observaciones: limpiarObservacionesOrden(data.obs || ''),
        },
        lineas: (data.lineas || []).map((l: any) => ({
          modelo: l.m,
          codigo: l.c || '',
          color: l.col || '',
          serie: l.ser || 'Adulto',
          numeracion: l.num || '',
          imageUrl: l.img || '',
          cantidadPares: l.qty,
          precioCosto: l.u || 0,
          subtotal: l.tot || 0,
          observacion: limpiarObservacionesOrden(l.obs || ''),
        })),
        totales: {
          totalPares: Number(data.pares || 0),
          totalPagar: Number(data.tot || 0),
        },
      };
      await descargarOrdenCompraPdf(pdfData);
    } else if (data.t === 'PEDIDO') {
      const pdfData: PedidoClientePdfData = {
        emisor: {
          nombre: data.e_nom || 'Establecimiento Comercial',
          ruc: data.e_ruc || '',
          direccion: data.e_dir || '',
          telefono: data.e_tel || '',
        },
        cliente: {
          nombre: data.c_nom || 'Cliente',
          cedula: data.c_id || '',
          telefono: data.c_tel || '',
          direccion: data.c_dir || '',
        },
        pedido: {
          numero: data.num || 'PED-0000',
          fecha: data.f || '',
          tipoPago: data.fp || (data.ref ? 'TRANSFERENCIA BANCARIA' : 'CONTADO'),
          comprobantePago: data.ref || undefined,
          referenciaPago: data.ref || undefined,
          observaciones: data.obs || '',
        },
        lineas: (data.lineas || []).map((l: any) => ({
          modelo: l.m,
          codigo: l.c,
          color: l.col,
          serie: l.ser || 'Adulto',
          numeracion: l.num,
          imageUrl: l.img,
          cantidadPares: l.qty,
          precioUnitario: l.u || 0,
          subtotal: l.tot || 0,
          observacion: l.obs,
        })),
        devoluciones: Array.isArray(data.devoluciones)
          ? data.devoluciones.map((d: any) => ({
              modelo: d.m || d.modelo || 'Calzado',
              color: d.col || d.color,
              serie: d.ser || d.serie,
              cantidadPares: Number(d.qty || d.cantidadPares || 1),
              motivo: d.motivo || d.mot,
              montoDescontado: Number(d.monto || d.montoDescontado || 0),
            }))
          : undefined,
        totales: {
          totalPares: Number(data.pares || 0),
          totalPagar: Number(data.tot || 0),
          totalDevoluciones: Number(data.tot_dev || data.totalDevoluciones || 0),
          adelanto: Number(data.ad || 0),
          saldoPendiente: data.sal !== undefined ? Number(data.sal) : Math.max(0, Number(data.tot || 0) - Number(data.ad || 0)),
          metodoAdelanto: data.met_ad || (data.ref ? 'TRANSFERENCIA' : 'EFECTIVO'),
          referenciaAdelanto: data.ref || undefined,
        },
      };
      await descargarPedidoClientePdf(pdfData);
    } else if (data.t === 'VENTA_POS') {
      const pdfData: TicketPosPdfData = {
        emisor: {
          nombre: data.e_nom || 'CALZADO COMERCIAL',
          ruc: data.e_ruc || '',
          direccion: data.e_dir || 'Cevallos, Tungurahua',
          telefono: data.e_tel || '',
        },
        comprobante: {
          numero: data.num || data.tc || 'TICKET POS',
          tipo: data.tc || 'COMPROBANTE DE VENTA',
          fecha: data.f || new Date().toLocaleString('es-EC'),
          formaPago: data.fp || 'EFECTIVO',
          detallePago: data.ref || undefined,
        },
        cliente: {
          nombre: data.c_nom || 'Consumidor Final',
          cedula: data.c_id || '9999999999',
          telefono: data.c_tel || '',
          email: data.c_mail || '',
          direccion: data.c_dir || '',
        },
        items: (data.items || []).map((it: any) => ({
          nombre: it.d || it.nombre || 'Calzado',
          cantidad: Number(it.c || it.cantidad || 1),
          tallaNumero: it.t || it.tallaNumero || '',
          precioUnitario: Number(it.u || it.precioUnitario || 0),
          subtotal: Number(it.tot || (Number(it.c || 1) * Number(it.u || 0))),
        })),
        totales: {
          subtotal: Number(data.sub || 0),
          descuento: Number(data.desc || 0),
          total: Number(data.tot || 0),
          pagaCon: data.pagaCon !== undefined ? Number(data.pagaCon) : undefined,
          vuelto: data.vuelto !== undefined ? Number(data.vuelto) : undefined,
        },
      };
      descargarTicketPosPdf(pdfData);
    } else if (data.t === 'HISTORIAL') {
      const pdfData: any = {
        emisor: {
          nombre: data.e_nom || 'Comercializadora de Calzado',
          ruc: data.e_ruc || '',
          direccion: data.e_dir || 'Cevallos, Tungurahua',
          telefono: data.e_tel || '',
          sucursal: 'Matriz',
        },
        cliente: {
          nombre: data.c_nom || 'Cliente',
          cedula: data.c_id || '',
          telefono: data.c_tel || '',
          direccion: data.c_dir || '',
        },
        periodo: {
          fechaInicio: data.f_ini || '',
          fechaFin: data.f_fin || '',
          esHistoricoCompleto: true,
        },
        resumen: {
          totalEntregasMonto: Number(data.ent_m || 0),
          totalParesEntregados: Number(data.ent_p || 0),
          totalAbonosMonto: Number(data.abo_m || 0),
          totalDevolucionesMonto: Number(data.dev_m || 0),
          saldoPendienteFinal: Number(data.saldo || 0),
          saldoAnteriorPeriodo: Number(data.ant_m || 0),
        },
        entregas: (data.entregas || []).map((e: any) => ({
          fecha: e.f,
          numeroNota: e.num,
          montoTotal: Number(e.tot || 0),
          totalPares: Number(e.pares || 0),
          items: (e.items || []).map((it: any) => {
            const qty = Number(it.qty || 0);
            const tot = Number(it.tot || 0);
            const u = Number(it.u || 0) > 0 ? Number(it.u) : (qty > 0 ? tot / qty : 0);
            return {
              modelo: it.m,
              color: it.c,
              serie: it.s ? formatearNombreSerie(it.s) : '',
              imageUrl: it.img,
              curvaTallas: it.curva || '',
              totalPares: qty,
              precioUnitario: Number(u.toFixed(2)),
              subtotal: tot,
            };
          }),
        })),
        abonos: (data.abonos || []).map((a: any) => ({
          fecha: a.f,
          numeroComprobante: a.num,
          formaPago: a.fp,
          monto: Number(a.m || 0),
          nuevoSaldo: Number(a.sal || 0),
        })),
        devoluciones: [],
      };
      await descargarHistorialPdf(pdfData);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
        <div className="w-12 h-12 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin"></div>
        <p className="mt-4 text-sm font-semibold text-slate-600">
          Cargando comprobante oficial digital...
        </p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white border border-slate-200 rounded-3xl p-8 max-w-md w-full text-center shadow-lg">
          <div className="w-16 h-16 bg-rose-50 text-rose-600 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-rose-100">
            <Receipt size={32} />
          </div>
          <h2 className="text-lg font-bold text-slate-900">Enlace No Válido</h2>
          <p className="text-xs text-slate-500 mt-2 mb-6">
            {error || 'No se pudo cargar el documento digital. Por favor solicite un nuevo enlace.'}
          </p>
          <a
            href="/"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold shadow-xs transition-colors"
          >
            Ir al inicio
          </a>
        </div>
      </div>
    );
  }

  const esAbono = data.t === 'ABONO';
  const esFactura = data.t === 'FACTURA';
  const esOrden = data.t === 'ORDEN';
  const esPedido = data.t === 'PEDIDO';
  const esVentaPos = data.t === 'VENTA_POS';
  const esHistorial = data.t === 'HISTORIAL';

  return (
    <div className="min-h-screen w-full bg-slate-100/70 py-6 sm:py-10 px-3 sm:px-6 pb-24 flex flex-col items-center justify-start overflow-y-auto">
      {/* Botones de acción flotantes / superiores */}
      <div className="w-full max-w-3xl mb-4 flex items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
          <span className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">
            Comprobante Digital Oficial
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Printer size={14} />
            <span>Imprimir</span>
          </button>

          <button
            type="button"
            onClick={handleDescargarPdf}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
          >
            <Download size={14} />
            <span>Descargar PDF</span>
          </button>
        </div>
      </div>

      {/* Tarjeta Oficial del Comprobante */}
      <div className="bg-white text-slate-900 border border-slate-200 rounded-3xl shadow-xl w-full max-w-3xl overflow-hidden print:shadow-none print:border-0 mb-10">
        {/* Cabecera decorativa */}
        <div className="bg-[#0F172A] text-white p-6 sm:p-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-emerald-500/20 text-emerald-300 rounded-lg text-[10px] font-extrabold uppercase tracking-wider mb-2 border border-emerald-500/30">
                <ShieldCheck size={12} />
                <span>Documento Verificado Electrónicamente</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                {data.e_nom || 'CALZADO Y COMERCIAL'}
              </h1>
              {data.e_ruc && (
                <p className="text-xs text-slate-300 font-mono mt-0.5">RUC: {data.e_ruc}</p>
              )}
              {data.e_dir && (
                <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-1">
                  <MapPin size={12} />
                  <span>{data.e_dir}</span>
                </p>
              )}
            </div>

            <div className="sm:text-right bg-white/10 p-3.5 rounded-2xl border border-white/15 shrink-0">
              <span className="text-[10px] uppercase font-bold text-emerald-400 block tracking-wider">
                {esAbono
                  ? 'Recibo Oficial de Abono'
                  : esPedido
                  ? 'Comprobante de Pedido'
                  : esFactura
                  ? 'Factura Electrónica'
                  : esVentaPos
                  ? 'Ticket de Venta en Mostrador'
                  : esHistorial
                  ? 'Historial Comercial y Financiero'
                  : 'Orden de Compra'}
              </span>
              <span className="text-base sm:text-lg font-mono font-black text-white block mt-0.5">
                {data.num || data.tc || 'TICKET'}
              </span>
              <span className="text-[11px] text-slate-300 flex items-center sm:justify-end gap-1 mt-1">
                <Calendar size={12} />
                <span>{data.f} {data.h ? `• ${data.h}` : ''}</span>
              </span>
            </div>
          </div>
        </div>

        {/* Cuerpo del comprobante */}
        <div className="p-6 sm:p-8 space-y-6">
          {/* Datos del Cliente o Proveedor */}
          <div className="p-4 bg-slate-50/80 border border-slate-200 rounded-2xl">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 block mb-2">
              {esOrden ? 'DATOS DEL PROVEEDOR' : 'DATOS DEL CLIENTE / RECEPTOR'}
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-slate-500 block text-[11px]">Nombre o Razón Social:</span>
                <strong className="text-slate-900 font-bold text-sm">
                  {esOrden ? data.p_nom : data.c_nom || 'Consumidor Final'}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block text-[11px]">RUC / Cédula:</span>
                <strong className="text-slate-900 font-mono font-semibold">
                  {esOrden ? data.p_ruc || 'N/A' : (data.c_id && data.c_id !== '9999999999' ? data.c_id : 'Consumidor Final')}
                </strong>
              </div>
              {(data.c_tel || data.p_tel) && (
                <div>
                  <span className="text-slate-500 block text-[11px]">Teléfono / WhatsApp:</span>
                  <span className="text-slate-700 font-mono">{data.c_tel || data.p_tel}</span>
                </div>
              )}
              {data.c_dir && (
                <div>
                  <span className="text-slate-500 block text-[11px]">Dirección:</span>
                  <span className="text-slate-700">{data.c_dir}</span>
                </div>
              )}
            </div>
          </div>

          {/* ═══ CUERPO: COMPROBANTE DE ABONO ═══ */}
          {esAbono && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <span className="text-xs font-extrabold uppercase text-slate-700 tracking-wider">
                  Detalle del Movimiento de Cartera
                </span>
                <span className="text-xs text-slate-500 flex items-center gap-1 font-medium">
                  <CreditCard size={13} className="text-emerald-600" />
                  <span>Método: <strong>{data.fp}</strong></span>
                  {data.ref ? ` (${data.ref})` : ''}
                </span>
              </div>

              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl">
                    <span className="text-[11px] font-semibold text-slate-500 block">Saldo Anterior</span>
                    <span className="text-base font-bold font-mono text-slate-700 mt-1 block">
                      ${Number(data.m_ant || 0).toFixed(2)}
                    </span>
                  </div>

                  <div className="p-4 bg-emerald-50/80 border border-emerald-200 rounded-2xl">
                    <span className="text-[11px] font-bold text-emerald-800 block">Abono Aplicado</span>
                    <span className="text-lg font-black font-mono text-emerald-700 mt-1 block">
                      -${Number(data.m_abo || 0).toFixed(2)}
                    </span>
                  </div>

                  <div className={`p-4 rounded-2xl border ${
                    Number(data.m_res || 0) <= 0
                      ? 'bg-blue-50/80 border-blue-200'
                      : 'bg-amber-50/80 border-amber-200'
                  }`}>
                    <span className={`text-[11px] font-bold block ${
                      Number(data.m_res || 0) <= 0 ? 'text-blue-800' : 'text-amber-800'
                    }`}>
                      Saldo Pendiente
                    </span>
                    <span className={`text-lg font-black font-mono mt-1 block ${
                      Number(data.m_res || 0) <= 0 ? 'text-blue-700' : 'text-amber-700'
                    }`}>
                      ${Number(data.m_res || 0).toFixed(2)}
                    </span>
                  </div>
                </div>

                {((Array.isArray(data.ent) && data.ent.length > 0) || (Array.isArray(data.dev) && data.dev.length > 0)) && (() => {
                  const tieneEnt = Array.isArray(data.ent) && data.ent.length > 0;
                  const tieneDev = Array.isArray(data.dev) && data.dev.length > 0;
                  const paresEnt = tieneEnt
                    ? data.ent.reduce((s: number, e: any) => s + (e.items || []).reduce((si: number, it: any) => si + Number(it.cantidadPares || 0), 0), 0)
                    : 0;
                  const totalEnt = tieneEnt
                    ? data.ent.reduce((s: number, e: any) => s + Number(e.monto || 0), 0)
                    : 0;
                  const paresDev = tieneDev
                    ? data.dev.reduce((s: number, d: any) => s + (d.items || []).reduce((si: number, it: any) => si + Number(it.cantidadPares || 0), 0), 0)
                    : 0;
                  const totalDev = tieneDev
                    ? data.dev.reduce((s: number, d: any) => s + Number(d.monto || 0), 0)
                    : 0;

                  return (
                    <div className={`grid gap-3 ${tieneEnt && tieneDev ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
                      {tieneEnt && (
                        <div className="px-4 py-3 bg-blue-50/80 border border-blue-200 rounded-2xl flex items-center justify-between gap-3">
                          <div>
                            <span className="text-[11px] font-bold text-blue-800 block whitespace-nowrap">
                              (+) Entregas del Día
                            </span>
                            <span className="text-[11px] font-semibold text-blue-600/90 block">
                              {paresEnt} {paresEnt === 1 ? 'par' : 'pares'} entregados
                            </span>
                          </div>
                          <span className="text-lg font-black font-mono text-blue-700 shrink-0">
                            +${totalEnt.toFixed(2)}
                          </span>
                        </div>
                      )}

                      {tieneDev && (
                        <div className="px-4 py-3 bg-rose-50/80 border border-rose-200 rounded-2xl flex items-center justify-between gap-3">
                          <div>
                            <span className="text-[11px] font-bold text-rose-800 block whitespace-nowrap">
                              (-) Devoluciones del Día
                            </span>
                            <span className="text-[11px] font-semibold text-rose-600/90 block">
                              {paresDev} {paresDev === 1 ? 'par' : 'pares'} devueltos
                            </span>
                          </div>
                          <span className="text-lg font-black font-mono text-rose-700 shrink-0">
                            -${totalDev.toFixed(2)}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {Array.isArray(data.ent) && data.ent.length > 0 && (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2.5">
                  <div className="text-[11px] font-extrabold uppercase text-slate-700 tracking-wider">
                    Entregas de Calzado en la Fecha
                  </div>
                  {data.ent.map((ent: any, idx: number) => (
                    <div key={idx} className="p-2.5 bg-white border border-slate-200 rounded-xl space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                        <span>{ent.nota || 'Nota de Entrega'}</span>
                        <span className="font-mono text-slate-900">+${Number(ent.monto || 0).toFixed(2)}</span>
                      </div>
                      {Array.isArray(ent.items) && ent.items.length > 0 && (
                        <div className="space-y-1 pt-1 border-t border-slate-100">
                          {ent.items.map((it: any, i2: number) => (
                            <div key={i2} className="flex items-start justify-between gap-2.5 text-[11px] text-slate-600 py-1">
                              <div className="flex items-start gap-2.5 min-w-0">
                                {it.imageUrl ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={it.imageUrl}
                                    alt={it.modelo}
                                    className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0 bg-white"
                                  />
                                ) : (
                                  <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-[10px] font-bold text-slate-400 shrink-0">
                                    {(it.modelo || 'CAL').slice(0, 3).toUpperCase()}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <span className="font-bold text-slate-800">{it.modelo}</span>
                                  {it.color ? ` (${it.color})` : ''}
                                  {it.serie ? ` · Serie: ${it.serie}` : ''}
                                  {it.etiquetaVolumen ? ` · ${it.etiquetaVolumen}` : ` · ${it.cantidadPares} pares`}
                                  {Number(it.precioUnitario || 0) > 0 ? ` · $${Number(it.precioUnitario).toFixed(2)} c/par` : ''}
                                  {it.tallas ? <span className="block text-[10px] text-slate-500">{it.tallas}</span> : null}
                                </div>
                              </div>
                              <span className="font-mono font-semibold text-slate-800 shrink-0">${Number(it.subtotal || 0).toFixed(2)}</span>
                            </div>
                          ))}
                          <div className="pt-1.5 mt-1 border-t border-slate-200/80 flex items-center justify-between text-[11px] text-slate-700">
                            <span>
                              Total de pares: <strong>{ent.items.reduce((s: number, it: any) => s + Number(it.cantidadPares || 0), 0)} pares</strong> · Pago: <strong>{data.fp || 'Crédito'}</strong>
                            </span>
                            <span className="font-mono font-extrabold text-slate-900">Total Pedido: ${Number(ent.monto || 0).toFixed(2)}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {Array.isArray(data.dev) && data.dev.length > 0 && (
                <div className="p-4 bg-rose-50/70 border border-rose-200 rounded-2xl space-y-2.5">
                  <div className="text-[11px] font-extrabold uppercase text-rose-800 tracking-wider">
                    Devoluciones Registradas en la Fecha
                  </div>
                  {data.dev.map((d: any, idx: number) => (
                    <div key={idx} className="p-2.5 bg-white border border-rose-200/80 rounded-xl space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs text-rose-900">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold">{d.descripcion || 'Devolución de calzado'}</span>
                          {d.destino && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 border border-rose-200">
                              {d.destino}
                            </span>
                          )}
                        </div>
                        <span className="font-mono font-bold text-rose-700 shrink-0">-${Number(d.monto || 0).toFixed(2)}</span>
                      </div>
                      {Array.isArray(d.items) && d.items.length > 0 && (
                        <div className="space-y-1 pt-1 border-t border-rose-100">
                          {d.items.map((it: any, i2: number) => (
                            <div key={i2} className="flex items-start justify-between gap-2.5 text-[11px] text-slate-600 py-1">
                              <div className="flex items-start gap-2.5 min-w-0">
                                {it.imageUrl ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={it.imageUrl}
                                    alt={it.modelo}
                                    className="w-10 h-10 rounded-lg object-cover border border-rose-200 shrink-0 bg-white"
                                  />
                                ) : (
                                  <div className="w-10 h-10 rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-center text-[10px] font-bold text-rose-400 shrink-0">
                                    {(it.modelo || 'CAL').slice(0, 3).toUpperCase()}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <span className="font-bold text-slate-800">{it.modelo}</span>
                                  {it.color ? ` (${it.color})` : ''}
                                  {it.serie ? ` · Serie: ${it.serie}` : ''}
                                  {it.etiquetaVolumen ? ` · ${it.etiquetaVolumen}` : ` · ${it.cantidadPares} pares`}
                                  {Number(it.precioUnitario || 0) > 0 ? ` · $${Number(it.precioUnitario).toFixed(2)} c/par` : ''}
                                  {it.tallas ? <span className="block text-[10px] text-rose-700/80 font-medium">{it.tallas}</span> : null}
                                </div>
                              </div>
                              <span className="font-mono font-semibold text-rose-700 shrink-0">-${Number(it.subtotal || 0).toFixed(2)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {((Array.isArray(data.ent) && data.ent.length > 0) || (Array.isArray(data.dev) && data.dev.length > 0)) && (() => {
                const saldoAnt = Number(data.m_ant || 0);
                const totalEnt = Array.isArray(data.ent)
                  ? data.ent.reduce((s: number, e: any) => s + Number(e.monto || 0), 0)
                  : 0;
                const totalDev = Array.isArray(data.dev)
                  ? data.dev.reduce((s: number, d: any) => s + Number(d.monto || 0), 0)
                  : 0;
                const totalAbono = Number(data.m_abo || 0);
                const totalNeto = Math.max(0, Math.round((saldoAnt + totalEnt - totalDev) * 100) / 100);
                const saldoFinal = Number(data.m_res || 0);

                return (
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl flex justify-end">
                    <div className="w-full sm:w-80 space-y-1.5 text-xs">
                      {saldoAnt > 0 && (
                        <div className="flex items-center justify-between text-slate-600">
                          <span>Saldo Anterior:</span>
                          <span className="font-mono font-semibold text-slate-800">${saldoAnt.toFixed(2)}</span>
                        </div>
                      )}
                      {totalEnt > 0 && (
                        <div className="flex items-center justify-between text-slate-700">
                          <span className="font-semibold">Total Pedido:</span>
                          <span className="font-mono font-bold text-slate-900">${totalEnt.toFixed(2)}</span>
                        </div>
                      )}
                      {totalDev > 0 && (
                        <div className="flex items-center justify-between text-rose-700">
                          <span className="font-semibold">Devolución:</span>
                          <span className="font-mono font-bold">- ${totalDev.toFixed(2)}</span>
                        </div>
                      )}
                      <div className="border-t border-slate-300 pt-1.5 flex items-center justify-between text-slate-900 font-extrabold">
                        <span>Total:</span>
                        <span className="font-mono">${totalNeto.toFixed(2)}</span>
                      </div>
                      {totalAbono > 0 && (
                        <div className="flex items-center justify-between text-emerald-700 font-bold">
                          <span>Abono:</span>
                          <span className="font-mono">- ${totalAbono.toFixed(2)}</span>
                        </div>
                      )}
                      <div className="border-t border-slate-300 pt-1.5 flex items-center justify-between text-sm font-black">
                        <span className="text-slate-900">Saldo Pendiente:</span>
                        <span className={`font-mono ${saldoFinal <= 0 ? 'text-emerald-600' : 'text-amber-700'}`}>
                          ${saldoFinal.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {Number(data.m_res || 0) <= 0 ? (
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center gap-2.5 text-emerald-800 text-xs font-bold">
                  <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                  <span>¡Excelente! Este abono ha saldado completamente la cuenta pendiente.</span>
                </div>
              ) : (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl text-[11px] text-slate-600 flex items-center justify-between">
                  <span>Agradecemos su puntualidad en los abonos acordados.</span>
                  <span className="font-semibold text-slate-900">Estado: Activo</span>
                </div>
              )}
            </div>
          )}

          {/* ═══ CUERPO: FACTURA ELECTRÓNICA ═══ */}
          {esFactura && (
            <div className="space-y-4">
              <span className="text-xs font-extrabold uppercase text-slate-700 tracking-wider block">
                Artículos Facturados
              </span>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 text-left">
                      <th className="py-2 font-bold">Cant.</th>
                      <th className="py-2 font-bold">Descripción</th>
                      <th className="py-2 text-right font-bold">P. Unit</th>
                      <th className="py-2 text-right font-bold">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {(data.items || []).map((it: any, idx: number) => (
                      <tr key={idx}>
                        <td className="py-2.5 font-bold font-mono text-slate-900">{it.c}</td>
                        <td className="py-2.5 text-slate-800">{it.d}</td>
                        <td className="py-2.5 text-right font-mono text-slate-700">${Number(it.u).toFixed(2)}</td>
                        <td className="py-2.5 text-right font-mono font-bold text-slate-900">${Number(it.t).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end pt-3 border-t border-slate-200">
                <div className="w-64 space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal:</span>
                    <span className="font-mono font-bold">${Number(data.sub || 0).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>IVA (15%):</span>
                    <span className="font-mono font-bold">${Number(data.iva || 0).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-base font-black text-slate-900 pt-1.5 border-t border-slate-300">
                    <span>TOTAL:</span>
                    <span className="font-mono text-emerald-700">${Number(data.tot || 0).toFixed(2)}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ═══ CUERPO: VENTA POS / TICKET DE MOSTRADOR ═══ */}
          {esVentaPos && (
            <div className="space-y-4">
              <span className="text-xs font-extrabold uppercase text-slate-700 tracking-wider block">
                Detalle de Calzado y Artículos Adquiridos
              </span>

              <div className="overflow-x-auto border border-slate-200 rounded-2xl bg-white shadow-2xs">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-3 px-3.5 text-center font-bold tracking-tight">Cant.</th>
                      <th className="py-3 px-3.5 text-left font-bold tracking-tight">Modelo / Descripción</th>
                      <th className="py-3 px-3.5 text-center font-bold tracking-tight">Talla</th>
                      <th className="py-3 px-4 text-right font-bold tracking-tight">P. Unitario</th>
                      <th className="py-3 px-4 text-right font-bold tracking-tight">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {(data.items || []).map((it: any, idx: number) => (
                      <tr key={idx} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-3 px-3.5 text-center font-mono font-bold text-slate-900">
                          {it.c || it.cantidad || 1}
                        </td>
                        <td className="py-3 px-3.5 font-bold text-slate-900">
                          {it.d || it.nombre || 'Calzado'}
                        </td>
                        <td className="py-3 px-3.5 text-center font-mono text-emerald-700 font-bold">
                          {it.t || it.tallaNumero ? `T${it.t || it.tallaNumero}` : '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-600">
                          ${Number(it.u || it.precioUnitario || 0).toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                          ${Number(it.tot || (Number(it.c || 1) * Number(it.u || 0))).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-200">
                <div className="text-xs text-slate-600">
                  <span>Forma de Pago: </span>
                  <strong className="font-bold text-slate-900">{data.fp || 'EFECTIVO'}</strong>
                </div>

                <div className="w-64 space-y-1.5 text-xs bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal:</span>
                    <span className="font-mono font-bold">${Number(data.sub || 0).toFixed(2)}</span>
                  </div>
                  {Number(data.desc || 0) > 0 && (
                    <div className="flex justify-between text-amber-600 font-bold">
                      <span>Descuento aplicado:</span>
                      <span className="font-mono">-${Number(data.desc).toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-base font-black text-slate-900 pt-1.5 border-t border-slate-300">
                    <span>TOTAL:</span>
                    <span className="font-mono text-emerald-700">${Number(data.tot || 0).toFixed(2)}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ═══ CUERPO: ORDEN DE COMPRA / PEDIDO DE CLIENTE ═══ */}
          {(esOrden || esPedido) && (
            <div className="space-y-4">
              {(() => {
                const obsValida = esOrden ? limpiarObservacionesOrden(data.obs) : data.obs;
                if (!obsValida) return null;
                return (
                  <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900">
                    <span className="font-extrabold text-[11px] uppercase tracking-wider block text-amber-800">
                      📝 {esPedido ? 'Observaciones del Pedido:' : 'Observaciones / Instrucciones de Producción:'}
                    </span>
                    <p className="mt-1 leading-relaxed text-slate-800">{obsValida}</p>
                  </div>
                );
              })()}

              <span className="text-xs font-extrabold uppercase text-slate-700 tracking-wider block">
                {esPedido ? 'Artículos y Modelos del Pedido' : 'Modelos y Numeración para Producción'}
              </span>

              <div className="overflow-x-auto border border-slate-200 rounded-2xl bg-white shadow-2xs">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-3 px-3.5 text-left font-bold tracking-tight">Modelo / Detalle</th>
                      <th className="py-3 px-3.5 text-left font-bold tracking-tight">Color</th>
                      <th className="py-3 px-3.5 text-left font-bold tracking-tight">Curva / Numeración</th>
                      <th className="py-3 px-4 text-center font-bold tracking-tight">Pares</th>
                      <th className="py-3 px-4 text-right font-bold tracking-tight">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {(data.lineas || []).map((l: any, idx: number) => {
                      const obsNota = esOrden ? limpiarObservacionesOrden(l.obs) : l.obs;
                      return (
                        <tr key={idx} className="hover:bg-slate-50/60 transition-colors">
                          <td className="py-3 px-3.5">
                            <div className="flex items-center gap-3">
                              <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0 shadow-2xs">
                                {l.img ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={l.img}
                                    alt={l.m || "Modelo"}
                                    className="w-full h-full object-cover"
                                    loading="lazy"
                                  />
                                ) : (
                                  <Package size={18} className="text-slate-400" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <span className="font-bold text-slate-900 block truncate">{l.m}</span>
                                <span className="text-[10px] text-slate-500 font-mono block">
                                  {l.c} {l.ser ? `• ${l.ser}` : ''}
                                </span>
                                {obsNota && (
                                  <span className="text-[10px] text-amber-900 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200 block mt-1 font-medium max-w-xs">
                                    Nota: {obsNota}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                        <td className="py-3 px-3.5 text-slate-700 whitespace-nowrap">{l.col || '—'}</td>
                        <td className="py-3 px-3.5 text-slate-600 font-mono text-[11px] leading-relaxed">
                          {l.num || 'Serie Estándar'}
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 font-mono font-bold text-xs border border-slate-200">
                            {l.qty} pares
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 text-xs whitespace-nowrap">
                          ${Number(l.tot || 0).toFixed(2)}
                        </td>
                      </tr>
                    );
                  })}
                  </tbody>
                </table>
              </div>

              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <span className="text-xs text-slate-500 font-medium block">
                      Total de pares: <strong className="text-slate-900 font-mono">{data.pares} pares</strong>
                    </span>
                    {(data.fp || data.ref) && (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-semibold border border-slate-200">
                        <CreditCard size={12} className="text-emerald-600" />
                        <span>Pago: <strong>{data.fp || 'TRANSFERENCIA'}</strong></span>
                        {data.ref ? <span className="font-mono text-emerald-600 font-bold">• Ref: #{data.ref}</span> : null}
                      </div>
                    )}
                  </div>

                  <div className="text-right space-y-1 bg-slate-50 p-3 rounded-2xl border border-slate-200 min-w-[200px]">
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-slate-500">{esPedido ? 'Total Pedido:' : 'Total Liquidar:'}</span>
                      <span className="font-bold font-mono text-slate-900">${Number(data.tot || 0).toFixed(2)}</span>
                    </div>

                    {Number(data.ad || 0) > 0 && (
                      <>
                        <div className="flex justify-between items-center text-xs text-emerald-600 font-semibold">
                          <span>Anticipo ({data.met_ad || 'Depósito'}):</span>
                          <span className="font-mono font-bold">-${Number(data.ad).toFixed(2)}</span>
                        </div>
                        <div className="flex justify-between items-center text-sm font-black pt-1 border-t border-slate-200">
                          <span className="text-amber-700">Saldo Pendiente:</span>
                          <span className="font-mono text-amber-600">${Number(data.sal || 0).toFixed(2)}</span>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ═══ CUERPO: HISTORIAL COMERCIAL Y FINANCIERO ═══ */}
          {esHistorial && (
            <div className="space-y-6">
              {/* KPIs de Resumen */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 bg-blue-50/80 border border-blue-200 rounded-2xl">
                  <span className="text-[10px] font-bold text-blue-800 uppercase block">Total Entregado</span>
                  <span className="text-base sm:text-lg font-black font-mono text-blue-700 mt-0.5 block">
                    ${Number(data.ent_m || 0).toFixed(2)}
                  </span>
                  <span className="text-[10px] text-blue-600 block mt-0.5">{data.ent_p || 0} pares</span>
                </div>

                <div className="p-3.5 bg-emerald-50/80 border border-emerald-200 rounded-2xl">
                  <span className="text-[10px] font-bold text-emerald-800 uppercase block">Total Abonado</span>
                  <span className="text-base sm:text-lg font-black font-mono text-emerald-700 mt-0.5 block">
                    -${Number(data.abo_m || 0).toFixed(2)}
                  </span>
                  <span className="text-[10px] text-emerald-600 block mt-0.5">Pagos recibidos</span>
                </div>

                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl">
                  <span className="text-[10px] font-bold text-slate-700 uppercase block">Devoluciones</span>
                  <span className="text-base sm:text-lg font-black font-mono text-slate-700 mt-0.5 block">
                    -${Number(data.dev_m || 0).toFixed(2)}
                  </span>
                  <span className="text-[10px] text-slate-500 block mt-0.5">Acreditadas</span>
                </div>

                <div className={`p-3.5 rounded-2xl border ${
                  Number(data.saldo || 0) <= 0
                    ? 'bg-emerald-50/80 border-emerald-200'
                    : 'bg-rose-50/80 border-rose-200'
                }`}>
                  <span className={`text-[10px] font-bold uppercase block ${
                    Number(data.saldo || 0) <= 0 ? 'text-emerald-800' : 'text-rose-800'
                  }`}>
                    Saldo Pendiente
                  </span>
                  <span className={`text-base sm:text-lg font-black font-mono mt-0.5 block ${
                    Number(data.saldo || 0) <= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}>
                    ${Number(data.saldo || 0).toFixed(2)}
                  </span>
                  <span className="text-[10px] text-slate-500 block mt-0.5">Al corte actual</span>
                </div>
              </div>

              {/* 1. Entregas de Producto (Variantes con imagen y serie) */}
              {Array.isArray(data.entregas) && data.entregas.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                    <span className="text-xs font-black uppercase text-slate-800 tracking-wider">
                      1. Resumen de Entregas Realizadas
                    </span>
                    <span className="text-xs text-slate-500">
                      {data.entregas.length} {data.entregas.length === 1 ? 'despacho' : 'despachos'}
                    </span>
                  </div>

                  <div className="space-y-3">
                    {data.entregas.map((ent: any, eIdx: number) => (
                      <div key={eIdx} className="p-3.5 bg-slate-50/80 border border-slate-200 rounded-2xl space-y-2.5">
                        <div className="flex items-center justify-between text-xs font-bold text-slate-800 border-b border-slate-200/60 pb-1.5">
                          <span>📦 {ent.num ? `Nota ${ent.num}` : `Entrega #${eIdx + 1}`} • {ent.f}</span>
                          <span className="text-blue-700 font-mono font-black">
                            {ent.pares || 0} pares • ${Number(ent.tot || 0).toFixed(2)}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {(ent.items || []).map((it: any, iIdx: number) => {
                            const qty = Number(it.qty || 0);
                            const tot = Number(it.tot || 0);
                            const precioUnit = Number(it.u || 0) > 0 ? Number(it.u) : (qty > 0 ? tot / qty : 0);
                            return (
                              <div key={iIdx} className="flex items-center gap-2.5 p-2 bg-white border border-slate-200/80 rounded-xl">
                                <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 shrink-0 overflow-hidden flex items-center justify-center">
                                  {it.img ? (
                                    <img src={it.img} alt={it.m} className="w-full h-full object-cover" />
                                  ) : (
                                    <Package size={16} className="text-slate-400" />
                                  )}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs font-bold text-slate-900 truncate">
                                    {it.m} {it.c ? `(${it.c})` : ''}
                                  </div>
                                  <div className="text-[10px] text-emerald-700 font-semibold truncate">
                                    {it.s ? `Serie: ${formatearNombreSerie(it.s)}` : 'Calzado'}
                                  </div>
                                  {it.curva && (
                                    <div className="text-[10px] text-slate-500 font-mono truncate mt-0.5">
                                      {it.curva}
                                    </div>
                                  )}
                                </div>
                                <div className="text-right shrink-0">
                                  <div className="text-xs font-black text-slate-800">{qty} pares</div>
                                  {precioUnit > 0 && (
                                    <div className="text-[10px] font-bold text-blue-700 font-mono">
                                      ${precioUnit.toFixed(2)} / par
                                    </div>
                                  )}
                                  <div className="text-[10px] font-mono text-slate-500">Total: ${tot.toFixed(2)}</div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 2. Extracto de Movimientos y Abonos */}
              {Array.isArray(data.abonos) && data.abonos.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                    <span className="text-xs font-black uppercase text-slate-800 tracking-wider">
                      2. Registro de Abonos y Cobros
                    </span>
                    <span className="text-xs text-slate-500">
                      {data.abonos.length} {data.abonos.length === 1 ? 'abono' : 'abonos'}
                    </span>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-100 text-slate-600 font-bold text-[10px] uppercase">
                        <tr>
                          <th className="p-2.5">Fecha</th>
                          <th className="p-2.5">Comprobante</th>
                          <th className="p-2.5">Método</th>
                          <th className="p-2.5 text-right">Monto Abonado</th>
                          <th className="p-2.5 text-right">Saldo Restante</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {data.abonos.map((ab: any, aIdx: number) => (
                          <tr key={aIdx} className={aIdx % 2 === 1 ? 'bg-slate-50/50' : 'bg-white'}>
                            <td className="p-2.5 font-medium text-slate-700">{ab.f}</td>
                            <td className="p-2.5 font-mono text-slate-900 font-bold">{ab.num || 'REC'}</td>
                            <td className="p-2.5 text-slate-600">{ab.fp || 'Efectivo'}</td>
                            <td className="p-2.5 text-right font-black font-mono text-emerald-600">
                              -${Number(ab.m || 0).toFixed(2)}
                            </td>
                            <td className="p-2.5 text-right font-mono text-slate-800 font-bold">
                              ${Number(ab.sal || 0).toFixed(2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Pie de página y sello de autenticidad */}
          <div className="pt-6 border-t border-dashed border-slate-200 text-center space-y-2">
            <div className="inline-flex items-center gap-1.5 text-slate-400 text-[11px]">
              <ShieldCheck size={14} className="text-emerald-600" />
              <span>Documento emitido electrónicamente por el sistema <strong>NEXORA</strong></span>
            </div>
            <p className="text-[10px] text-slate-400">
              Válido para archivo digital, respaldo contable y control comercial. Generado sin requerir descargas previas ni consumo de almacenamiento.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ComprobantePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center">
          <div className="w-10 h-10 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin"></div>
        </div>
      }
    >
      <ComprobanteContent />
    </Suspense>
  );
}
