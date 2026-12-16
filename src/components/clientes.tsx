"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { ApiService } from "../services/api.service";
import { db } from "../db/local-db";
import {
  Plus, Search, Loader2, Users, Edit2, CheckCircle,
  AlertCircle, X, RefreshCw, Phone, Mail, MapPin, User, UserPlus, CreditCard,
  DollarSign, ShieldAlert, FileText, Clock, Tag, MessageCircle, Copy, Check,
  Flame, Sparkles, Send, Gift, Calendar, UserX, AlertTriangle, ArrowUpRight, Building,
  Wallet
} from "lucide-react";
import { getClienteReputacion } from "../utils/cliente-reputacion";
import ConfirmModal from "./ui/confirm-modal";
import UnsavedChangesModal from "./ui/unsaved-changes-modal";
import {
  validarCedula,
  validarRuc,
  validarTelefonoCelular,
  validarDocumentoEcuador,
  normalizarTelefonoCelular,
} from "../utils/ecuador-validators";
import {
  formatearNombres,
  formatearApellidos,
  formatearEmail,
  validarEmailEstricto,
  formatearTelefono,
  formatearDireccion,
  capitalizarNombreCompleto,
  normalizarParaBusqueda,
} from "../utils/text-formatters";
import { abrirWhatsAppUniversal } from "../utils/whatsapp";

const getFechaHoraActualLocal = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const getFechaActualLocal = (diasOffset = 0) => {
  const d = new Date(Date.now() + diasOffset * 86400000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};



interface ClientesProps {
  online: boolean;
  activeSucursalId?: string;
  sucursales?: { id: string; name: string; isMatriz: boolean }[];
}

interface Cliente {
  id: string;
  nombre: string;
  apellido?: string;
  telefono?: string;
  email?: string;
  cedula?: string;
  ruc?: string;
  direccion?: string;
  notas?: string;
  saldoAFavor?: number;
  limiteCredito?: number;
  creditoUtilizado?: number;
  creditoDisponible?: number;
  cupoDisponible?: number;
  score?: number;
  scoringCredito?: number;
  nivelCredito?: string;
  totalCompras?: number;
  comprasSinAtraso?: number;
  activo: boolean;
  tenantId?: string;
  sucursalNombre?: string;
  createdAt?: string;
}

interface ClienteInactivo extends Cliente {
  diasSinComprar: number;
  ultimaCompraFecha: string;
  ultimoMonto: number;
  nuncaCompro: boolean;
  rangoInactividad: '30_A_60_DIAS' | '60_A_90_DIAS' | 'MAS_DE_90_DIAS';
}

const INPUT = "w-full px-3 py-2.5 bg-[var(--muted)]/40 border border-[var(--border)] rounded-xl text-sm focus:outline-none focus:border-[#0F172A] transition-colors";

function Lbl({ t, req }: { t: string; req?: boolean }) {
  return (
    <label className="block text-[10px] font-bold text-[var(--muted-foreground)] uppercase tracking-wider mb-1.5">
      {t}{req && <span className="text-red-400 ml-0.5">*</span>}
    </label>
  );
}

function nivelColor(nivel: string) {
  if (nivel === "NIVEL_4") return "bg-yellow-500/10 text-yellow-600 border-yellow-500/20";
  if (nivel === "NIVEL_3") return "bg-purple-500/10 text-purple-700 border-purple-500/20";
  if (nivel === "NIVEL_2") return "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20";
  if (nivel === "NIVEL_1") return "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20";
  return "bg-rose-500/10 text-rose-500 border-rose-500/20";
}

function scoreColor(s: number) {
  if (s >= 80) return "text-emerald-600";
  if (s >= 60) return "text-amber-600";
  if (s >= 40) return "text-orange-500";
  return "text-red-500";
}

function getScoreValue(c: { score?: number; scoringCredito?: number } | null | undefined) {
  return Number(c?.score ?? c?.scoringCredito ?? 0);
}

export default function ClientesComponent({ online, activeSucursalId, sucursales }: ClientesProps) {
  // Pestañas de Navegación
  const [vista, setVista] = useState<'DIRECTORIO' | 'INACTIVOS'>('DIRECTORIO');

  // Estado Directorio
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [selected, setSelected] = useState<Cliente | null>(null);
  const [showMobileDetailModal, setShowMobileDetailModal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [saving, setSaving] = useState(false);
  const [updatingLevel, setUpdatingLevel] = useState(false);

  // Estado Clientes Inactivos (Fase E2)
  const [inactivos, setInactivos] = useState<ClienteInactivo[]>([]);
  const [loadingInactivos, setLoadingInactivos] = useState(false);
  const [filtroRangoInactivo, setFiltroRangoInactivo] = useState<'TODOS' | '30_A_60_DIAS' | '60_A_90_DIAS' | 'MAS_DE_90_DIAS'>('TODOS');
  const [showModalWhatsApp, setShowModalWhatsApp] = useState(false);
  const [clienteWhatsApp, setClienteWhatsApp] = useState<ClienteInactivo | null>(null);
  const [mensajeWhatsAppCustom, setMensajeWhatsAppCustom] = useState('');
  const [plantillaSeleccionada, setPlantillaSeleccionada] = useState<'ABANDONO' | 'DESCUENTO_6_PARES' | 'NUEVA_COLECCION'>('ABANDONO');

  // === Estado para modal de cambios sin guardar ===
  const [showDiscardModal, setShowDiscardModal] = useState(false);
  const pendingCloseRef = useRef<(() => void) | null>(null);
  const clienteFormSnapshotRef = useRef<string>("");

  // Modal de Confirmación UI (reemplaza confirm nativo)
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
    danger?: boolean;
    onConfirm: () => void | Promise<void>;
  }>({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: () => {},
  });

  // Config del Negocio y topes de crédito vigentes
  const [businessNombre, setBusinessNombre] = useState('NEXORA');
  const [nivelesLimite, setNivelesLimite] = useState<Record<string, number>>({
    SIN_CREDITO: 0,
    NIVEL_1: 300,
    NIVEL_2: 700,
    NIVEL_3: 1500,
    NIVEL_4: 3000,
  });

  // Campos del formulario cliente
  const [nombre, setNombre] = useState("");
  const [apellido, setApellido] = useState("");
  const [telefono, setTelefono] = useState("");
  const [email, setEmail] = useState("");
  const [tipoDoc, setTipoDoc] = useState<"CEDULA" | "RUC" | "PASAPORTE">("CEDULA");
  const [numDoc, setNumDoc] = useState("");
  const [direccion, setDireccion] = useState("");
  const [notas, setNotas] = useState("");
  const [docErr, setDocErr] = useState("");
  const [telErr, setTelErr] = useState("");

  // Saldo anterior / Deuda inicial al crear cliente
  const [tieneDeudaAnterior, setTieneDeudaAnterior] = useState(false);
  const [deudaAnteriorMonto, setDeudaAnteriorMonto] = useState("");
  const [deudaAnteriorConcepto, setDeudaAnteriorConcepto] = useState("Saldo anterior pendiente");
  const [deudaAnteriorFechaEmision, setDeudaAnteriorFechaEmision] = useState(() => getFechaHoraActualLocal());
  const [deudaAnteriorFechaVencimiento, setDeudaAnteriorFechaVencimiento] = useState(() => getFechaActualLocal(30));
  const [deudaAnteriorNotas, setDeudaAnteriorNotas] = useState("");

  useEffect(() => {
    loadClientes();
    loadBusinessInfo();
    loadNivelesCredito();
    if (vista === 'INACTIVOS') loadInactivos();
  }, [online, vista, activeSucursalId]);

  useEffect(() => {
    const onConfigChanged = () => {
      loadNivelesCredito();
      loadClientes(true);
    };
    window.addEventListener("nexora:config-changed", onConfigChanged);
    return () => window.removeEventListener("nexora:config-changed", onConfigChanged);
  }, [online]);

  // === Snapshot del formulario de cliente al abrir ===
  useEffect(() => {
    if (showCreate || showEdit) {
      clienteFormSnapshotRef.current = JSON.stringify({ nombre, apellido, telefono, email, tipoDoc, numDoc, direccion, notas, tieneDeudaAnterior, deudaAnteriorMonto });
    }
  }, [showCreate, showEdit]);

  // === Dirty check helpers ===
  const isClienteFormDirty = useCallback(() => {
    if (!showCreate && !showEdit) return false;
    const current = JSON.stringify({ nombre, apellido, telefono, email, tipoDoc, numDoc, direccion, notas, tieneDeudaAnterior, deudaAnteriorMonto });
    return current !== clienteFormSnapshotRef.current;
  }, [showCreate, showEdit, nombre, apellido, telefono, email, tipoDoc, numDoc, direccion, notas, tieneDeudaAnterior, deudaAnteriorMonto]);

  // === Cierre seguro de modal (con dirty check) ===
  const safeDismissModal = useCallback((closeFn: () => void, isDirty: boolean) => {
    if (isDirty) {
      pendingCloseRef.current = closeFn;
      setShowDiscardModal(true);
    } else {
      closeFn();
    }
  }, []);

  const closeClienteModal = useCallback(() => {
    setShowCreate(false); setShowEdit(false); resetForm();
  }, []);

  const closeWhatsAppModal = useCallback(() => {
    setShowModalWhatsApp(false);
  }, []);

  // === Global Escape key handler ===
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (showDiscardModal) return; // Don't close if discard modal is open
      if (confirmModal.isOpen) { setConfirmModal(p => ({ ...p, isOpen: false })); return; }
      if (showMobileDetailModal) { e.preventDefault(); setShowMobileDetailModal(false); return; }
      if (showCreate || showEdit) { e.preventDefault(); safeDismissModal(closeClienteModal, isClienteFormDirty()); return; }
      if (showModalWhatsApp) { e.preventDefault(); closeWhatsAppModal(); return; }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [showMobileDetailModal, showCreate, showEdit, showModalWhatsApp, showDiscardModal, confirmModal.isOpen, safeDismissModal, closeClienteModal, closeWhatsAppModal, isClienteFormDirty]);

  const loadNivelesCredito = async () => {
    try {
      if (online) {
        const nivelesData = await ApiService.get("/configuracion/niveles-credito");
        if (Array.isArray(nivelesData) && nivelesData.length > 0) {
          const mapa: Record<string, number> = {
            SIN_CREDITO: 0,
            NIVEL_1: 300,
            NIVEL_2: 700,
            NIVEL_3: 1500,
            NIVEL_4: 3000,
          };
          for (const item of nivelesData) {
            if (item?.nivel) {
              mapa[item.nivel] = Number(item.limiteDolares ?? 0);
            }
          }
          setNivelesLimite(mapa);
        }
      }
    } catch {
      // mantiene valores base si no están disponibles
    }
  };

  const loadBusinessInfo = async () => {
    try {
      if (online) {
        const b = await ApiService.get('/configuracion/negocio');
        if (b && b.nombre) setBusinessNombre(b.nombre);
      }
    } catch {
      // fallback
    }
  };

  const lastActiveClienteIdRef = useRef<string | null>(null);

  const loadClientes = async (isSilent = false) => {
    if (!isSilent && clientes.length === 0) {
      setLoading(true);
    }
    try {
      if (online) {
        const data = await ApiService.get("/clientes");
        setClientes(Array.isArray(data) ? data : []);
        await db.clientes.clear();
        if (Array.isArray(data)) {
          await db.clientes.bulkPut(
            data.map((c: any) => ({
              id: c.id,
              nombre: `${c.nombre || ""} ${c.apellido || ""}`.trim(),
              cedula: c.cedula || c.ruc || "S/N",
              email: c.email,
              telefono: c.telefono,
              saldoAFavor: c.saldoAFavor ? Number(c.saldoAFavor) : 0,
              limiteCredito: c.limiteCredito || 0,
              cupoDisponible: c.cupoDisponible || 0,
              score: getScoreValue(c),
              nivelCredito: c.nivelCredito || "SIN_CREDITO",
            }))
          );
        }
      } else {
        const local = await db.clientes.toArray();
        setClientes(local.map((c: any) => ({
          ...c, nombre: c.nombre, apellido: "", activo: true,
          nivelCredito: c.nivelCredito || "SIN_CREDITO",
        })));
      }
    } catch (e: any) {
      console.error("Error cargando clientes:", e);
    } finally {
      setLoading(false);
      const targetId = lastActiveClienteIdRef.current;
      if (targetId) {
        const scrollToElement = (attempt = 0) => {
          const el = document.getElementById(`cliente-dir-row-${targetId}`) || document.getElementById(`cliente-card-${targetId}`);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            el.classList.add('bg-blue-500/10', 'transition-all');
            setTimeout(() => {
              el?.classList.remove('bg-blue-500/10');
            }, 2000);
            lastActiveClienteIdRef.current = null;
          } else if (attempt < 8) {
            setTimeout(() => scrollToElement(attempt + 1), 80);
          } else {
            lastActiveClienteIdRef.current = null;
          }
        };
        setTimeout(() => scrollToElement(), 60);
      }
    }
  };

  const loadInactivos = async () => {
    setLoadingInactivos(true);
    try {
      if (online) {
        const data = await ApiService.get("/clientes/inactivos?dias=30");
        setInactivos(Array.isArray(data) ? data : []);
      }
    } catch (e: any) {
      console.error("Error cargando clientes inactivos:", e);
    } finally {
      setLoadingInactivos(false);
    }
  };

  const resetForm = () => {
    setNombre(""); setApellido(""); setTelefono(""); setEmail("");
    setTipoDoc("CEDULA"); setNumDoc(""); setDireccion(""); setNotas("");
    setError(""); setDocErr(""); setTelErr("");
    setTieneDeudaAnterior(false);
    setDeudaAnteriorMonto("");
    setDeudaAnteriorConcepto("Saldo anterior pendiente");
    setDeudaAnteriorFechaEmision(getFechaHoraActualLocal());
    setDeudaAnteriorFechaVencimiento(getFechaActualLocal(30));
    setDeudaAnteriorNotas("");
  };

  const openCreate = () => { resetForm(); setShowCreate(true); };
  const openEdit = (c: Cliente) => {
    setNombre(c.nombre || ""); setApellido(c.apellido || "");
    setTelefono(c.telefono || ""); setEmail(c.email || "");
    setDireccion(c.direccion || ""); setNotas(c.notas || "");
    
    if (c.ruc) {
      setTipoDoc("RUC");
      setNumDoc(c.ruc);
    } else if (c.cedula && c.cedula.length !== 10) {
      setTipoDoc("PASAPORTE");
      setNumDoc(c.cedula);
    } else {
      setTipoDoc("CEDULA");
      setNumDoc(c.cedula || "");
    }

    setTieneDeudaAnterior(false);
    setDeudaAnteriorMonto("");
    setDeudaAnteriorConcepto("Saldo anterior pendiente");
    setDeudaAnteriorFechaEmision(getFechaHoraActualLocal());
    setDeudaAnteriorFechaVencimiento(getFechaActualLocal(30));
    setDeudaAnteriorNotas("");
    
    setError(""); setDocErr(""); setTelErr("");
    setShowEdit(true);
  };

  const validateForm = (): boolean => {
    let valid = true;
    setError("");
    setTelErr("");
    setDocErr("");

    if (!nombre.trim() || !apellido.trim() || !telefono.trim()) {
      setError("Nombre, Apellido y Teléfono Celular son obligatorios.");
      return false;
    }

    // Validación del Teléfono Celular Ecuador (10 dígitos, empieza por 09)
    if (!validarTelefonoCelular(telefono)) {
      setTelErr("El número celular debe tener exactamente 10 dígitos y empezar con 09 (ej. 0991234567).");
      valid = false;
    }

    // Validación estricta de Email (si se ingresó)
    if (email) {
      const emailRes = validarEmailEstricto(email);
      if (!emailRes.valido) {
        setError(emailRes.mensaje || "El correo electrónico ingresado no es válido.");
        valid = false;
      }
    }

    // Validación de Documento de Identificación (Cédula 10 dígitos módulo 10 / RUC 13 dígitos terminado en 001)
    if (numDoc) {
      const docRes = validarDocumentoEcuador(tipoDoc, numDoc);
      if (!docRes.valido) {
        setDocErr(docRes.mensaje || "Documento de identificación inválido.");
        valid = false;
      }
    }

    // Validación de Deuda Anterior al crear o editar cliente
    if ((showCreate || showEdit) && tieneDeudaAnterior) {
      const montoNum = parseFloat(String(deudaAnteriorMonto).replace(',', '.'));
      if (isNaN(montoNum) || montoNum <= 0) {
        setError("El monto de la deuda anterior debe ser mayor a $0.00.");
        return false;
      }
      if (!deudaAnteriorConcepto.trim()) {
        setError("Por favor especifica el concepto o motivo de la deuda anterior.");
        return false;
      }
    }

    return valid;
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;
    setSaving(true);
    try {
      const telNormalizado = normalizarTelefonoCelular(telefono);
      const cedulaVal = tipoDoc === "CEDULA" || tipoDoc === "PASAPORTE" ? (numDoc ? numDoc.trim() : undefined) : undefined;
      const rucVal = tipoDoc === "RUC" ? (numDoc ? numDoc.trim() : undefined) : undefined;

      let clienteCreadoId = "";
      if (online) {
        const res = await ApiService.post("/clientes", {
          nombre: nombre.trim(),
          apellido: apellido.trim(),
          telefono: telNormalizado,
          email: email.trim() || undefined,
          cedula: cedulaVal,
          ruc: rucVal,
          direccion: direccion.trim() || undefined,
          notas: notas.trim() || undefined,
        });
        clienteCreadoId = res?.id || res?.data?.id || (typeof res === 'string' ? res : "");

        // Si se indicó saldo anterior / deuda previa, se asocia automáticamente a la cartera de cobros
        const montoNum = parseFloat(String(deudaAnteriorMonto).replace(',', '.'));
        if (tieneDeudaAnterior && clienteCreadoId && !isNaN(montoNum) && montoNum > 0) {
          try {
            await ApiService.post('/financiero/cobros/deuda-manual', {
              clientId: clienteCreadoId,
              monto: montoNum,
              concepto: deudaAnteriorConcepto.trim() || 'Saldo anterior pendiente',
              fechaEmision: deudaAnteriorFechaEmision ? new Date(deudaAnteriorFechaEmision).toISOString() : new Date().toISOString(),
              fechaVencimiento: deudaAnteriorFechaVencimiento || getFechaActualLocal(30),
              notas: deudaAnteriorNotas.trim() || undefined,
              sucursalId: (activeSucursalId && activeSucursalId !== 'TODAS') ? activeSucursalId : undefined,
            });
            setSuccess(`Cliente registrado exitosamente con saldo anterior de $${montoNum.toFixed(2)}.`);
          } catch (errDeuda: any) {
            console.error("Aviso con saldo inicial:", errDeuda);
            setSuccess("Cliente registrado, pero ocurrió una observación al guardar el saldo inicial: " + (errDeuda.message || ''));
          }
        } else {
          setSuccess("Cliente registrado correctamente.");
        }
      } else {
        await db.clientes.add({
          id: `offline-${Date.now()}`,
          nombre: `${nombre.trim()} ${apellido.trim()}`.trim(),
          cedula: numDoc ? numDoc.trim() : "S/N",
          email: email.trim() || undefined,
          telefono: telNormalizado,
          limiteCredito: 0, cupoDisponible: 0, score: 0, nivelCredito: "SIN_CREDITO",
        });
        setSuccess("Cliente registrado localmente (offline).");
      }
      setShowCreate(false); resetForm(); loadClientes(true);
      setTimeout(() => setSuccess(""), 4000);
    } catch (err: any) {
      let msg = err.message || "Error al registrar el cliente.";
      if (typeof msg === 'string' && (msg.includes("tenantId") || msg.toLowerCase().includes("tenant"))) {
        msg = "Por favor, selecciona una sucursal en la barra superior antes de registrar un cliente.";
      }
      setError(msg);
    } finally { setSaving(false); }
  };

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    if (!validateForm()) return;
    setSaving(true);
    try {
      const telNormalizado = normalizarTelefonoCelular(telefono);
      const cedulaVal = tipoDoc === "CEDULA" || tipoDoc === "PASAPORTE" ? (numDoc ? numDoc.trim() : undefined) : undefined;
      const rucVal = tipoDoc === "RUC" ? (numDoc ? numDoc.trim() : undefined) : undefined;

      await ApiService.patch(`/clientes/${selected.id}`, {
        nombre: nombre.trim(),
        apellido: apellido.trim(),
        telefono: telNormalizado,
        email: email.trim() || undefined,
        cedula: cedulaVal,
        ruc: rucVal,
        direccion: direccion.trim() || undefined,
        notas: notas.trim() || undefined,
      });

      // Si se indicó saldo anterior / deuda pendiente al editar
      const montoNum = parseFloat(String(deudaAnteriorMonto).replace(',', '.'));
      if (tieneDeudaAnterior && selected.id && !isNaN(montoNum) && montoNum > 0) {
        try {
          await ApiService.post('/financiero/cobros/deuda-manual', {
            clientId: selected.id,
            monto: montoNum,
            concepto: deudaAnteriorConcepto.trim() || 'Saldo anterior pendiente',
            fechaEmision: deudaAnteriorFechaEmision ? new Date(deudaAnteriorFechaEmision).toISOString() : new Date().toISOString(),
            fechaVencimiento: deudaAnteriorFechaVencimiento || getFechaActualLocal(30),
            notas: deudaAnteriorNotas.trim() || undefined,
            sucursalId: (activeSucursalId && activeSucursalId !== 'TODAS') ? activeSucursalId : undefined,
          });
          setSuccess(`Cliente actualizado y registrado saldo anterior de $${montoNum.toFixed(2)}.`);
        } catch (errDeuda: any) {
          console.error("Aviso con saldo inicial:", errDeuda);
          setSuccess("Cliente actualizado, pero ocurrió una observación al guardar el saldo: " + (errDeuda.message || ''));
        }
      } else {
        setSuccess("Cliente actualizado correctamente.");
      }

      if (selected?.id) {
        lastActiveClienteIdRef.current = selected.id;
      }
      setShowEdit(false); setSelected(null); resetForm(); loadClientes(true);
      setTimeout(() => setSuccess(""), 4000);
    } catch (err: any) {
      let msg = err.message || "Error al actualizar el cliente.";
      if (typeof msg === 'string' && (msg.includes("tenantId") || msg.toLowerCase().includes("tenant"))) {
        msg = "Por favor, selecciona una sucursal en la barra superior antes de guardar los cambios.";
      }
      setError(msg);
    } finally { setSaving(false); }
  };

  const handleAjustarNivel = async (clienteId: string, nuevoNivel: string) => {
    try {
      setUpdatingLevel(true);
      setError("");
      await ApiService.post(`/clientes/${clienteId}/ajustar-nivel`, { nuevoNivel });
      setSuccess(`Línea de crédito actualizada a: ${nuevoNivel === "SIN_CREDITO" ? "Sin Crédito (Bloqueado)" : nuevoNivel.replace("_", " ")}`);
      const updatedData = await ApiService.get("/clientes");
      if (Array.isArray(updatedData)) {
        setClientes(updatedData);
        const updatedObj = updatedData.find((c: Cliente) => c.id === clienteId);
        if (updatedObj) setSelected(updatedObj);
      }
      setTimeout(() => setSuccess(""), 4000);
    } catch (err: any) {
      setError(err.message || "Error al actualizar la línea de crédito");
    } finally {
      setUpdatingLevel(false);
    }
  };

  // ── Generador de Mensajes de WhatsApp para Inactivos (Enfoque Mayorista) ──
  const abrirModalReactivacion = (cliente: ClienteInactivo) => {
    setClienteWhatsApp(cliente);
    const nombreCliente = `${cliente.nombre || ''}`.trim() || 'Estimado/a';
    
    // Plantilla Mayorista por defecto (persuasiva para reactivar compras al por mayor)
    const msgDefault = `¡Hola ${nombreCliente}! 👋 Te saludamos desde ${businessNombre}. Hace tiempito no renovamos el stock de tu negocio y queremos que sigas generando excelentes márgenes de ganancia 📈.\n\nNos acaba de salir una producción exclusiva de calzado en cuero 100% garantizado con altísima rotación comercial. En pedidos a partir de media docena (6 pares) o docenas completas, te activamos precio mayorista directo de fábrica + prioridad de despacho con Transporte Los Andes 🚚📦.\n\n¿Te comparto el catálogo mayorista con los modelos más pedidos para apartar tu lote antes de que se agote la producción semanal? 👞✨`;
    
    setMensajeWhatsAppCustom(msgDefault);
    setPlantillaSeleccionada('ABANDONO');
    setShowModalWhatsApp(true);
  };

  const aplicarPlantilla = (tipo: 'ABANDONO' | 'DESCUENTO_6_PARES' | 'NUEVA_COLECCION') => {
    if (!clienteWhatsApp) return;
    setPlantillaSeleccionada(tipo);
    const nombreCliente = `${clienteWhatsApp.nombre || ''}`.trim() || 'Estimado/a';

    if (tipo === 'ABANDONO') {
      setMensajeWhatsAppCustom(`¡Hola ${nombreCliente}! 👋 Te saludamos desde ${businessNombre}. Hace tiempito no renovamos el stock de tu negocio y queremos que sigas generando excelentes márgenes de ganancia 📈.\n\nNos acaba de salir una producción exclusiva de calzado en cuero 100% garantizado con altísima rotación comercial. En pedidos a partir de media docena (6 pares) o docenas completas, te activamos precio mayorista directo de fábrica + prioridad de despacho con Transporte Los Andes 🚚📦.\n\n¿Te comparto el catálogo mayorista con los modelos más pedidos para apartar tu lote antes de que se agote la producción semanal? 👞✨`);
    } else if (tipo === 'DESCUENTO_6_PARES') {
      setMensajeWhatsAppCustom(`Estimado/a ${nombreCliente}, ¡un gusto saludarte desde ${businessNombre}! 👞🔥 Los locales comerciales están teniendo gran salida con nuestra nueva línea de calzado de cuero para esta temporada.\n\nPara respaldar tu inventario, en tu próximo pedido por curvas o bultos (desde 6 pares) te garantizamos precio especial de fabricante y facilidades en tu compra 💼.\n\n¿Qué numeraciones y modelos necesitas para abastecer tu vitrina esta semana? ¡Escríbenos para enviarte el catálogo digital! 📲`);
    } else {
      setMensajeWhatsAppCustom(`¡Hola ${nombreCliente}! ⚡ Solo por esta semana en ${businessNombre} abrimos cupos de producción con descuento especial por volumen a partir de 6 pares para nuestros clientes aliados.\n\nAprovecha precios directos de fábrica antes del reajuste de temporada 💸. ¡Asegura tu pedido antes de que se complete el despacho semanal!\n\n¿Revisamos tu pedido hoy mismo? 🚚💨`);
    }
  };

  const enviarWhatsAppInactivo = () => {
    if (!clienteWhatsApp || !clienteWhatsApp.telefono) return;
    abrirWhatsAppUniversal(clienteWhatsApp.telefono, mensajeWhatsAppCustom);
    setShowModalWhatsApp(false);
  };

  // Filtrado y Ordenamiento Alfabético por Apellido (Directorio)
  const filtered = clientes
    .filter(c => {
      const q = normalizarParaBusqueda(search);
      if (!q) return true;
      const fullName = normalizarParaBusqueda(`${c.nombre || ""} ${c.apellido || ""}`);
      const email = normalizarParaBusqueda(c.email);
      const cedula = (c.cedula || "").toLowerCase();
      const ruc = (c.ruc || "").toLowerCase();
      const telefono = (c.telefono || "").toLowerCase();
      return (
        fullName.includes(q) ||
        cedula.includes(q) ||
        ruc.includes(q) ||
        telefono.includes(q) ||
        email.includes(q)
      );
    })
    .sort((a, b) => {
      // Con RUC = nombre comercial → ordenar por nombre; sin RUC → ordenar por apellido
      const claveA = a.ruc ? (a.nombre || "").trim().toLowerCase() : (a.apellido || a.nombre || "").trim().toLowerCase();
      const claveB = b.ruc ? (b.nombre || "").trim().toLowerCase() : (b.apellido || b.nombre || "").trim().toLowerCase();
      const comp = claveA.localeCompare(claveB, "es", { sensitivity: "base" });
      if (comp !== 0) return comp;
      // Desempate: nombre dentro del mismo grupo
      const nombreA = (a.nombre || "").trim().toLowerCase();
      const nombreB = (b.nombre || "").trim().toLowerCase();
      return nombreA.localeCompare(nombreB, "es", { sensitivity: "base" });
    });

  // Filtrado e Inactivos ordenados
  const inactivosFiltrados = inactivos
    .filter(c => {
      if (filtroRangoInactivo === 'TODOS') return true;
      return c.rangoInactividad === filtroRangoInactivo;
    })
    .sort((a, b) => {
      // Con RUC = nombre comercial → ordenar por nombre; sin RUC → ordenar por apellido
      const claveA = a.ruc ? (a.nombre || "").trim().toLowerCase() : (a.apellido || a.nombre || "").trim().toLowerCase();
      const claveB = b.ruc ? (b.nombre || "").trim().toLowerCase() : (b.apellido || b.nombre || "").trim().toLowerCase();
      const comp = claveA.localeCompare(claveB, "es", { sensitivity: "base" });
      if (comp !== 0) return comp;
      return (a.nombre || "").trim().toLowerCase().localeCompare((b.nombre || "").trim().toLowerCase(), "es", { sensitivity: "base" });
    });

  return (
    <div className="space-y-5">
      {/* ── Header & Pestañas ── */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-extrabold text-xl tracking-tight text-[var(--foreground)] flex items-center gap-2">
            <span>Gestión de Clientes</span>
            {inactivos.length > 0 && (
              <span className="px-2 py-0.5 bg-amber-500/10 text-amber-600 border border-amber-500/20 rounded-full text-xs font-bold flex items-center gap-1">
                <Clock size={11} /> {inactivos.length} inactivos
              </span>
            )}
          </h2>
          <p className="text-xs text-[var(--muted-foreground)] mt-0.5 font-medium">
            Directorio de contactos, scoring crediticio y fidelización de clientes inactivos
          </p>
        </div>

        {/* Pestañas de Navegación */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 p-1 bg-[var(--muted)]/40 border border-[var(--border)] rounded-2xl w-full sm:w-fit">
          <button
            onClick={() => setVista('DIRECTORIO')}
            className={`flex-1 sm:flex-initial flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
              vista === 'DIRECTORIO'
                ? 'bg-[#0F172A] text-white shadow-xs'
                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            <Users size={14} />
            <span>Directorio ({clientes.length})</span>
          </button>

          <button
            onClick={() => setVista('INACTIVOS')}
            className={`flex-1 sm:flex-initial flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all relative ${
              vista === 'INACTIVOS'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'text-[var(--muted-foreground)] hover:text-amber-600'
            }`}
          >
            <Clock size={14} />
            <span>Fidelización Inactivos</span>
            {inactivos.length > 0 && (
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                vista === 'INACTIVOS' ? 'bg-white text-amber-900' : 'bg-amber-500/20 text-amber-600'
              }`}>
                {inactivos.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {success && (
        <div className="flex items-center gap-2 p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 text-sm rounded-xl">
          <CheckCircle size={16} /> {success}
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 p-3 bg-red-500/10 border border-red-500/20 text-red-500 text-sm rounded-xl">
          <AlertCircle size={16} /> {error}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════ */}
      {/* VISTA 1: DIRECTORIO DE CLIENTES & SCORING                      */}
      {/* ══════════════════════════════════════════════════════════════ */}
      {vista === 'DIRECTORIO' && (
        <div className="flex gap-6 h-full animate-in fade-in duration-150">
          {/* Lista de clientes */}
          <div className="flex-1 space-y-4 min-w-0">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 w-full">
              <div className="relative w-full sm:flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)] pointer-events-none" size={16} />
                <input
                  type="text"
                  placeholder="Buscar por nombre, cédula, RUC, teléfono o email..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-[var(--card)] border border-[var(--border)] rounded-xl text-sm focus:outline-none focus:border-[#0F172A] focus:ring-2 focus:ring-[#0F172A]/10 transition-all shadow-2xs"
                />
              </div>
              <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap sm:flex-nowrap">
                <button
                  type="button"
                  onClick={() => loadClientes()}
                  className="p-2.5 border border-[var(--border)] rounded-xl text-[var(--muted-foreground)] hover:bg-[var(--muted)] transition-colors shrink-0 cursor-pointer"
                  title="Actualizar listado"
                >
                  <RefreshCw size={16} />
                </button>
                <button
                  type="button"
                  onClick={openCreate}
                  className="flex-1 sm:flex-initial flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0F172A] hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer whitespace-nowrap"
                >
                  <Plus size={16} /><span>Nuevo Cliente</span>
                </button>
              </div>
            </div>

            {/* Tabla Directorio */}
            {loading && clientes.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-16 text-[var(--muted-foreground)]">
                <Loader2 className="animate-spin text-[#0F172A] mb-3" size={36} />
                <span className="text-sm">Cargando clientes...</span>
              </div>
            ) : filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-16 bg-[var(--card)] border border-[var(--border)] border-dashed rounded-2xl text-[var(--muted-foreground)]">
                <Users size={48} className="mb-4 opacity-30" />
                <p className="font-semibold">Sin clientes registrados</p>
                <p className="text-xs mt-1">Haz clic en "Nuevo Cliente" para registrar el primero.</p>
              </div>
            ) : (
              <>
                {/* Vista Móvil (Tarjetas 100% ancho adaptable) */}
                <div className="md:hidden space-y-3">
              {filtered.map(c => {
                const rep = getClienteReputacion(c);
                const limite = Number(c.limiteCredito ?? 0);
                const utilizado = Number(c.creditoUtilizado ?? 0);
                const disponible = Number(c.creditoDisponible ?? c.cupoDisponible ?? Math.max(0, limite - utilizado));
                const scoreVal = getScoreValue(c);

                return (
                  <div
                    id={`cliente-card-${c.id}`}
                    key={c.id}
                    onClick={() => { setSelected(c); setShowMobileDetailModal(true); }}
                    className={`bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 shadow-xs space-y-3 transition-all cursor-pointer hover:border-[#0F172A]/40 active:scale-[0.99] ${
                      selected?.id === c.id ? "ring-2 ring-emerald-500/50 bg-[#0F172A]/5" : ""
                    }`}
                  >
                    {/* Cabecera del Cliente */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-2xl bg-[#0F172A]/10 text-[#0F172A] flex items-center justify-center text-sm font-black shrink-0">
                          {(c.nombre || "?").charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <h4 className="font-extrabold text-sm text-[var(--foreground)] truncate capitalize">
                            {capitalizarNombreCompleto(c.apellido || '') ? `${capitalizarNombreCompleto(c.apellido || '')} ` : ''}{capitalizarNombreCompleto(c.nombre || '')}
                          </h4>
                          <div className="flex items-center gap-2 text-[11px] text-[var(--muted-foreground)] flex-wrap">
                            {(c.cedula || c.ruc) && (
                              <span className="font-mono">C.I: {c.cedula || c.ruc}</span>
                            )}
                            {c.telefono && (
                              <span>• {c.telefono}</span>
                            )}
                          </div>
                        </div>
                      </div>

                      {activeSucursalId === 'TODAS' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20 shrink-0">
                          <Building size={10} />
                          <span>{c.sucursalNombre || "Matriz"}</span>
                        </span>
                      )}
                    </div>

                    {/* Badges de Scoring & Reputación */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-black border ${scoreColor(scoreVal)} bg-[var(--muted)]/50`}>
                        <span>Score: {scoreVal}</span>
                      </span>
                      <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border ${nivelColor(c.nivelCredito || "SIN_CREDITO")}`}>
                        {(c.nivelCredito || "SIN_CREDITO").replace("_", " ")}
                      </span>
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] border ${rep.badgeClass}`}>
                        <span>{rep.icon}</span>
                        <span>{rep.label}</span>
                      </span>
                      {Number(c.saldoAFavor || 0) > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
                          <Wallet size={10} />
                          ${Number(c.saldoAFavor).toFixed(2)} a favor
                        </span>
                      )}
                    </div>

                    {/* Resumen Financiero: Cupo y Límite */}
                    <div className="grid grid-cols-2 gap-2 bg-[var(--muted)]/30 p-2.5 rounded-xl text-xs border border-[var(--border)]">
                      <div>
                        <span className="text-[10px] text-[var(--muted-foreground)] block">Cupo Disponible:</span>
                        <span className="font-black text-emerald-600 font-mono text-sm">${disponible.toFixed(2)}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-[var(--muted-foreground)] block">Límite Crédito:</span>
                        <span className="font-bold text-[var(--foreground)] font-mono text-sm">${limite.toFixed(2)}</span>
                      </div>
                    </div>

                    {/* Acciones Rápidas */}
                    <div className="flex items-center gap-2 pt-2 border-t border-[var(--border)]">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelected(c);
                          openEdit(c);
                        }}
                        className="flex-1 py-2 px-3 bg-[var(--muted)] hover:bg-[var(--muted)]/80 text-[var(--foreground)] text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
                      >
                        <Edit2 size={13} />
                        <span>Editar</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelected(c);
                          setShowMobileDetailModal(true);
                        }}
                        className="flex-1 py-2 px-3 bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                      >
                        <CreditCard size={13} />
                        <span>Scoring & Crédito</span>
                      </button>
                    </div>
                  </div>
                );
              })}
              <div className="px-3 py-2 text-xs text-[var(--muted-foreground)] text-center">
                {filtered.length} cliente{filtered.length !== 1 ? "s" : ""} {search ? "encontrado" : "en total"}{search ? `s para "${search}"` : ""}
              </div>
            </div>

            {/* Vista Tabla (Tablets y Desktop con overflow controlado) */}
            <div className="hidden md:block bg-[var(--card)] border border-[var(--border)] rounded-2xl overflow-hidden shadow-sm">
              <div className="overflow-x-auto scrollbar-thin">
                <table className="w-full text-sm min-w-[900px]">
                  <thead>
                    <tr className="border-b border-[var(--border)] bg-[var(--muted)]/30">
                      <th className="text-left px-4 py-3 text-[10px] font-bold text-[var(--muted-foreground)] uppercase tracking-wider">Cliente</th>
                      {activeSucursalId === 'TODAS' && (
                        <th className="text-center px-4 py-3 text-[10px] font-bold text-[var(--muted-foreground)] uppercase tracking-wider">Sucursal</th>
                      )}
                      <th className="text-left px-4 py-3 text-[10px] font-bold text-[var(--muted-foreground)] uppercase tracking-wider">Cédula / RUC</th>
                      <th className="text-left px-4 py-3 text-[10px] font-bold text-[var(--muted-foreground)] uppercase tracking-wider hidden lg:table-cell">Contacto</th>
                      <th className="text-center px-4 py-3 text-[10px] font-bold text-[var(--muted-foreground)] uppercase tracking-wider">Score</th>
                      <th className="text-center px-4 py-3 text-[10px] font-bold text-[var(--muted-foreground)] uppercase tracking-wider">Nivel</th>
                      <th className="text-center px-4 py-3 text-[10px] font-bold text-[var(--muted-foreground)] uppercase tracking-wider">Reputación</th>
                      <th className="text-right px-4 py-3 text-[10px] font-bold text-[var(--muted-foreground)] uppercase tracking-wider">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {filtered.map(c => {
                      const rep = getClienteReputacion(c);

                      return (
                        <tr
                          id={`cliente-dir-row-${c.id}`}
                          key={c.id}
                          onClick={() => {
                            setSelected(c);
                            if (typeof window !== 'undefined' && window.innerWidth < 1280) {
                              setShowMobileDetailModal(true);
                            }
                          }}
                          className={`hover:bg-[var(--muted)]/20 cursor-pointer transition-colors ${selected?.id === c.id ? "bg-[#0F172A]/5" : ""}`}
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-[#0F172A]/10 text-[#0F172A] flex items-center justify-center text-xs font-bold shrink-0">
                                {(c.nombre || "?").charAt(0).toUpperCase()}
                              </div>
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-semibold text-sm capitalize">{capitalizarNombreCompleto(c.apellido || '') ? `${capitalizarNombreCompleto(c.apellido || '')} ` : ''}{capitalizarNombreCompleto(c.nombre || '')}</span>
                                  {Number(c.saldoAFavor || 0) > 0 && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
                                      <Wallet size={10} />
                                      ${Number(c.saldoAFavor).toFixed(2)} a favor
                                    </span>
                                  )}
                                </div>
                                {c.direccion && <div className="text-[10px] text-[var(--muted-foreground)] truncate max-w-[160px]">{c.direccion}</div>}
                              </div>
                            </div>
                          </td>
                          {activeSucursalId === 'TODAS' && (
                            <td className="px-4 py-3 text-center">
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-extrabold bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20 shadow-2xs">
                                <Building size={11} className="shrink-0" />
                                <span>{c.sucursalNombre || "Matriz"}</span>
                              </span>
                            </td>
                          )}
                          <td className="px-4 py-3">
                            <span className="text-xs font-mono text-[var(--muted-foreground)]">{c.cedula || c.ruc || "—"}</span>
                          </td>
                          <td className="px-4 py-3 hidden lg:table-cell">
                            <div className="text-xs font-semibold text-[var(--foreground)]">{c.telefono || "—"}</div>
                            {c.email && <div className="text-[10px] text-[var(--muted-foreground)]">{c.email}</div>}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className={`font-bold text-sm ${scoreColor(getScoreValue(c))}`}>{getScoreValue(c)}</span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border ${nivelColor(c.nivelCredito || "SIN_CREDITO")}`}>
                              {(c.nivelCredito || "SIN_CREDITO").replace("_", " ")}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] border ${rep.badgeClass}`} title={rep.descripcion}>
                              <span>{rep.icon}</span>
                              <span>{rep.label}</span>
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={e => { e.stopPropagation(); setSelected(c); setShowMobileDetailModal(true); }}
                                className="p-2 rounded-lg text-[var(--muted-foreground)] hover:text-[#0F172A] hover:bg-[#0F172A]/10 transition-colors xl:hidden"
                                title="Ver Perfil y Scoring"
                              >
                                <CreditCard size={14} />
                              </button>
                              <button
                                onClick={e => { e.stopPropagation(); setSelected(c); openEdit(c); }}
                                className="p-2 rounded-lg text-[var(--muted-foreground)] hover:text-[#0F172A] hover:bg-[#0F172A]/10 transition-colors"
                                title="Editar cliente"
                              >
                                <Edit2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="px-4 py-3 border-t border-[var(--border)] text-xs text-[var(--muted-foreground)]">
                {filtered.length} cliente{filtered.length !== 1 ? "s" : ""} {search ? "encontrado" : "en total"}{search ? `s para "${search}"` : ""}
              </div>
            </div>
          </>
        )}
          </div>

          {/* Panel Lateral de Detalle */}
          <div className="w-72 shrink-0 hidden xl:block">
            {selected ? (
              <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 space-y-5 sticky top-4 shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-[#0F172A]/10 text-[#0F172A] flex items-center justify-center text-lg font-black">
                    {(selected.nombre || "?").charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <div className="font-bold text-sm capitalize">{capitalizarNombreCompleto(selected.apellido || '') ? `${capitalizarNombreCompleto(selected.apellido || '')} ` : ''}{capitalizarNombreCompleto(selected.nombre || '')}</div>
                    <div className={`text-[10px] px-2 py-0.5 rounded-lg border inline-block mt-0.5 font-semibold ${nivelColor(selected.nivelCredito || "SIN_CREDITO")}`}>
                      {selected.nivelCredito?.replace("_", " ")}
                    </div>
                  </div>
                </div>

                {/* Insignia de Perfil y Reputación */}
                {(() => {
                  const rep = getClienteReputacion(selected);
                  return (
                    <div className={`p-3 rounded-xl border flex items-start gap-2.5 ${rep.badgeClass}`}>
                      <span className="text-xl shrink-0 mt-0.5">{rep.icon}</span>
                      <div>
                        <div className="text-xs font-black">{rep.label}</div>
                        <div className="text-[10px] opacity-90 mt-0.5 leading-tight">{rep.descripcion}</div>
                      </div>
                    </div>
                  );
                })()}

                <div className="space-y-2 text-xs text-[var(--muted-foreground)]">
                  {activeSucursalId === 'TODAS' && (
                    <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 font-bold bg-amber-500/10 px-2 py-1 rounded-lg border border-amber-500/20">
                      <Building size={13} />
                      <span>Sucursal: {selected.sucursalNombre || "Matriz"}</span>
                    </div>
                  )}
                  {selected.telefono && <div className="flex items-center gap-2"><Phone size={13} />{selected.telefono}</div>}
                  {selected.email && <div className="flex items-center gap-2"><Mail size={13} />{selected.email}</div>}
                  {selected.cedula && <div className="flex items-center gap-2"><User size={13} />C.I: {selected.cedula}</div>}
                  {selected.ruc && <div className="flex items-center gap-2"><FileText size={13} />RUC: {selected.ruc}</div>}
                  {selected.direccion && <div className="flex items-center gap-2"><MapPin size={13} />{selected.direccion}</div>}
                </div>

                {(() => {
                  const limite = Number(selected.limiteCredito ?? 0);
                  const utilizado = Number(selected.creditoUtilizado ?? 0);
                  const disponible = Number(selected.creditoDisponible ?? selected.cupoDisponible ?? Math.max(0, limite - utilizado));
                  const scoreVal = getScoreValue(selected);

                  return (
                    <>
                      <div className="p-3 bg-[var(--muted)]/30 rounded-xl border border-[var(--border)]">
                        <div className="text-[10px] text-[var(--muted-foreground)] font-semibold uppercase tracking-wider">Score Crediticio</div>
                        <div className={`text-2xl font-black mt-1 ${scoreColor(scoreVal)}`}>{scoreVal}<span className="text-xs text-[var(--muted-foreground)] ml-1">/ 100</span></div>
                      </div>

                      {Number(selected.saldoAFavor ?? 0) > 0 && (
                        <div className="p-3.5 bg-emerald-500/10 dark:bg-emerald-950/40 border border-emerald-500/30 dark:border-emerald-800/60 rounded-xl space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] text-emerald-800 dark:text-emerald-300 font-bold uppercase tracking-wider flex items-center gap-1.5">
                              <Wallet size={13} className="text-emerald-600 dark:text-emerald-400" /> Saldo a Favor
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                              Disponible
                            </span>
                          </div>
                          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
                            ${Number(selected.saldoAFavor).toFixed(2)}
                          </div>
                          <div className="text-[10px] text-emerald-700/90 dark:text-emerald-300/90 leading-tight">
                            Crédito a favor para aplicar a nuevas compras o compensación.
                          </div>
                        </div>
                      )}

                      <div className="space-y-2">
                        <div className="flex justify-between items-center text-xs">
                          <span className="text-[var(--muted-foreground)] flex items-center gap-1.5"><DollarSign size={13} />Cupo Disponible</span>
                          <span className="font-bold text-emerald-600">${disponible.toFixed(2)}</span>
                        </div>
                        <div className="flex justify-between items-center text-xs">
                          <span className="text-[var(--muted-foreground)] flex items-center gap-1.5"><ShieldAlert size={13} />Límite de Crédito</span>
                          <span className="font-bold">${limite.toFixed(2)}</span>
                        </div>
                      </div>
                    </>
                  );
                })()}

                {selected.notas && (
                  <div className="p-3 bg-[var(--muted)]/20 rounded-xl text-xs text-[var(--muted-foreground)] border border-[var(--border)]">
                    <span className="font-semibold block mb-1">Notas:</span>{selected.notas}
                  </div>
                )}

                {/* Control Administrativo de Crédito */}
                <div className="p-3.5 bg-[var(--muted)]/20 rounded-2xl border border-[var(--border)] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted-foreground)] flex items-center gap-1.5">
                      <CreditCard size={13} /> Autorización de Crédito
                    </span>
                    {updatingLevel && <Loader2 size={12} className="animate-spin text-[#0F172A]" />}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={updatingLevel}
                      onClick={() => handleAjustarNivel(selected.id, "SIN_CREDITO")}
                      className={`py-1.5 px-2 rounded-xl text-[11px] font-bold border transition-all ${
                        selected.nivelCredito === "SIN_CREDITO"
                          ? "bg-red-500 text-white border-red-500 shadow-sm"
                          : "bg-[var(--card)] text-[var(--muted-foreground)] border-[var(--border)] hover:bg-red-500/10 hover:text-red-500"
                      }`}
                    >
                      Sin Crédito (${Number(nivelesLimite.SIN_CREDITO ?? 0).toLocaleString("en-US")})
                    </button>

                    <button
                      type="button"
                      disabled={updatingLevel}
                      onClick={() => handleAjustarNivel(selected.id, "NIVEL_1")}
                      className={`py-1.5 px-2 rounded-xl text-[11px] font-bold border transition-all ${
                        selected.nivelCredito === "NIVEL_1"
                          ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                          : "bg-[var(--card)] text-[var(--muted-foreground)] border-[var(--border)] hover:bg-blue-500/10 hover:text-blue-600"
                      }`}
                    >
                      Nivel 1 (${Number(nivelesLimite.NIVEL_1 ?? 300).toLocaleString("en-US")})
                    </button>

                    <button
                      type="button"
                      disabled={updatingLevel}
                      onClick={() => handleAjustarNivel(selected.id, "NIVEL_2")}
                      className={`py-1.5 px-2 rounded-xl text-[11px] font-bold border transition-all ${
                        selected.nivelCredito === "NIVEL_2"
                          ? "bg-amber-600 text-white border-amber-600 shadow-sm"
                          : "bg-[var(--card)] text-[var(--muted-foreground)] border-[var(--border)] hover:bg-amber-500/10 hover:text-amber-600"
                      }`}
                    >
                      Nivel 2 (${Number(nivelesLimite.NIVEL_2 ?? 700).toLocaleString("en-US")})
                    </button>

                    <button
                      type="button"
                      disabled={updatingLevel}
                      onClick={() => handleAjustarNivel(selected.id, "NIVEL_3")}
                      className={`py-1.5 px-2 rounded-xl text-[11px] font-bold border transition-all ${
                        selected.nivelCredito === "NIVEL_3"
                          ? "bg-purple-600 text-white border-purple-600 shadow-sm"
                          : "bg-[var(--card)] text-[var(--muted-foreground)] border-[var(--border)] hover:bg-purple-500/10 hover:text-purple-600"
                      }`}
                    >
                      Nivel 3 (${Number(nivelesLimite.NIVEL_3 ?? 1500).toLocaleString("en-US")})
                    </button>

                    <button
                      type="button"
                      disabled={updatingLevel}
                      onClick={() => handleAjustarNivel(selected.id, "NIVEL_4")}
                      className={`col-span-2 py-1.5 px-2 rounded-xl text-[11px] font-bold border transition-all ${
                        selected.nivelCredito === "NIVEL_4"
                          ? "bg-yellow-600 text-white border-yellow-600 shadow-sm"
                          : "bg-[var(--card)] text-[var(--muted-foreground)] border-[var(--border)] hover:bg-yellow-500/10 hover:text-yellow-600"
                      }`}
                    >
                      Nivel 4 (Oro / VIP - ${Number(nivelesLimite.NIVEL_4 ?? 3000).toLocaleString("en-US")})
                    </button>
                  </div>
                </div>

                <button
                  onClick={() => { setSelected(selected); openEdit(selected); }}
                  className="w-full py-2.5 flex items-center justify-center gap-2 border border-[#0F172A] text-[#0F172A] rounded-xl text-xs font-semibold hover:bg-[#0F172A]/10 transition-colors cursor-pointer"
                >
                  <Edit2 size={14} /> Editar cliente
                </button>
              </div>
            ) : (
              <div className="p-8 text-center text-[var(--muted-foreground)] bg-[var(--card)] border border-[var(--border)] border-dashed rounded-2xl">
                <Users size={32} className="mx-auto mb-3 opacity-30" />
                <p className="text-sm font-semibold">Selecciona un cliente</p>
                <p className="text-xs mt-1">Haz clic en cualquier fila para ver el perfil crediticio.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════ */}
      {/* MODAL MÓVIL: PERFIL, SCORING Y AUTORIZACIÓN DE CRÉDITO        */}
      {/* ══════════════════════════════════════════════════════════════ */}
      {showMobileDetailModal && selected && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150 xl:hidden"
          onMouseDown={(e) => { if (e.target === e.currentTarget) setShowMobileDetailModal(false); }}
          onClick={(e) => { if (e.target === e.currentTarget) setShowMobileDetailModal(false); }}
        >
          <div className="relative bg-[var(--card)] border-t sm:border border-[var(--border)] w-full max-w-lg rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col h-[92dvh] sm:h-auto max-h-[92dvh] sm:max-h-[88vh] animate-in slide-in-from-bottom-6 sm:zoom-in-95 duration-200">
            {/* Header del Modal Móvil */}
            <div className="p-4 sm:p-5 pr-14 sm:pr-16 border-b border-[var(--border)] bg-[#0F172A] text-white shrink-0 flex items-center justify-between">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-white/10 text-emerald-400 flex items-center justify-center text-sm font-black shrink-0 border border-white/10">
                  {(selected.nombre || "?").charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <h3 className="font-extrabold text-sm sm:text-base text-white truncate capitalize">
                    {capitalizarNombreCompleto(selected.apellido || '') ? `${capitalizarNombreCompleto(selected.apellido || '')} ` : ''}{capitalizarNombreCompleto(selected.nombre || '')}
                  </h3>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className={`text-[10px] px-2 py-0.5 rounded-lg border font-semibold ${nivelColor(selected.nivelCredito || "SIN_CREDITO")}`}>
                      {selected.nivelCredito?.replace("_", " ")}
                    </span>
                    {selected.sucursalNombre && (
                      <span className="text-[10px] text-slate-300 font-medium">
                        • {selected.sucursalNombre}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Botón Cerrar (X) */}
              <button
                type="button"
                onClick={() => setShowMobileDetailModal(false)}
                className="absolute top-4 sm:top-5 right-4 sm:right-5 p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                title="Cerrar ventana"
              >
                <X size={18} />
              </button>
            </div>

            {/* Contenido con scroll */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 text-xs">
              {/* Insignia de Perfil y Reputación */}
              {(() => {
                const rep = getClienteReputacion(selected);
                return (
                  <div className={`p-3 rounded-xl border flex items-start gap-2.5 ${rep.badgeClass}`}>
                    <span className="text-xl shrink-0 mt-0.5">{rep.icon}</span>
                    <div>
                      <div className="text-xs font-black">{rep.label}</div>
                      <div className="text-[10px] opacity-90 mt-0.5 leading-tight">{rep.descripcion}</div>
                    </div>
                  </div>
                );
              })()}

              {/* Tarjeta de Score Crediticio */}
              {(() => {
                const limite = Number(selected.limiteCredito ?? 0);
                const utilizado = Number(selected.creditoUtilizado ?? 0);
                const disponible = Number(selected.creditoDisponible ?? selected.cupoDisponible ?? Math.max(0, limite - utilizado));
                const scoreVal = getScoreValue(selected);

                return (
                  <div className="space-y-3">
                    <div className="p-4 bg-[var(--muted)]/30 rounded-2xl border border-[var(--border)] flex items-center justify-between">
                      <div>
                        <div className="text-[10px] text-[var(--muted-foreground)] font-bold uppercase tracking-wider">Score Crediticio</div>
                        <div className={`text-3xl font-black mt-1 ${scoreColor(scoreVal)}`}>
                          {scoreVal}<span className="text-xs text-[var(--muted-foreground)] font-normal ml-1">/ 100</span>
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] text-[var(--muted-foreground)] block font-semibold">Evaluación</span>
                        <span className="text-xs font-black text-[var(--foreground)]">{scoreVal >= 80 ? "Bajo Riesgo" : scoreVal >= 50 ? "Riesgo Moderado" : "Alto Riesgo"}</span>
                      </div>
                    </div>

                    {Number(selected.saldoAFavor ?? 0) > 0 && (
                      <div className="p-3.5 bg-emerald-500/10 dark:bg-emerald-950/40 border border-emerald-500/30 dark:border-emerald-800/60 rounded-xl space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] text-emerald-800 dark:text-emerald-300 font-bold uppercase tracking-wider flex items-center gap-1.5">
                            <Wallet size={13} className="text-emerald-600 dark:text-emerald-400" /> Saldo a Favor
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                            Disponible
                          </span>
                        </div>
                        <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
                          ${Number(selected.saldoAFavor).toFixed(2)}
                        </div>
                        <div className="text-[10px] text-emerald-700/90 dark:text-emerald-300/90 leading-tight">
                          Crédito a favor para aplicar a nuevas compras o compensación.
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2 bg-[var(--muted)]/20 p-3 rounded-xl border border-[var(--border)]">
                      <div>
                        <span className="text-[10px] text-[var(--muted-foreground)] flex items-center gap-1 block">
                          <DollarSign size={12} /> Cupo Disponible:
                        </span>
                        <span className="font-black text-emerald-600 font-mono text-base">${disponible.toFixed(2)}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-[var(--muted-foreground)] flex items-center gap-1 block">
                          <ShieldAlert size={12} /> Límite Crédito:
                        </span>
                        <span className="font-bold text-[var(--foreground)] font-mono text-base">${limite.toFixed(2)}</span>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Control Administrativo de Crédito */}
              <div className="p-4 bg-[var(--muted)]/20 rounded-2xl border border-[var(--border)] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--foreground)] flex items-center gap-1.5">
                    <CreditCard size={14} className="text-emerald-600" /> Opciones de Scoring & Nivel de Crédito
                  </span>
                  {updatingLevel && <Loader2 size={13} className="animate-spin text-[#0F172A]" />}
                </div>
                <p className="text-[10px] text-[var(--muted-foreground)]">
                  Selecciona el nivel autorizado para ajustar el cupo máximo de crédito del cliente:
                </p>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={updatingLevel}
                    onClick={() => handleAjustarNivel(selected.id, "SIN_CREDITO")}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      selected.nivelCredito === "SIN_CREDITO"
                        ? "bg-red-500 text-white border-red-500 shadow-sm"
                        : "bg-[var(--card)] text-[var(--muted-foreground)] border-[var(--border)] hover:bg-red-500/10 hover:text-red-500"
                    }`}
                  >
                    Sin Crédito (${Number(nivelesLimite.SIN_CREDITO ?? 0).toLocaleString("en-US")})
                  </button>

                  <button
                    type="button"
                    disabled={updatingLevel}
                    onClick={() => handleAjustarNivel(selected.id, "NIVEL_1")}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      selected.nivelCredito === "NIVEL_1"
                        ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                        : "bg-[var(--card)] text-[var(--muted-foreground)] border-[var(--border)] hover:bg-blue-500/10 hover:text-blue-600"
                    }`}
                  >
                    Nivel 1 (${Number(nivelesLimite.NIVEL_1 ?? 300).toLocaleString("en-US")})
                  </button>

                  <button
                    type="button"
                    disabled={updatingLevel}
                    onClick={() => handleAjustarNivel(selected.id, "NIVEL_2")}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      selected.nivelCredito === "NIVEL_2"
                        ? "bg-amber-600 text-white border-amber-600 shadow-sm"
                        : "bg-[var(--card)] text-[var(--muted-foreground)] border-[var(--border)] hover:bg-amber-500/10 hover:text-amber-600"
                    }`}
                  >
                    Nivel 2 (${Number(nivelesLimite.NIVEL_2 ?? 700).toLocaleString("en-US")})
                  </button>

                  <button
                    type="button"
                    disabled={updatingLevel}
                    onClick={() => handleAjustarNivel(selected.id, "NIVEL_3")}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      selected.nivelCredito === "NIVEL_3"
                        ? "bg-purple-600 text-white border-purple-600 shadow-sm"
                        : "bg-[var(--card)] text-[var(--muted-foreground)] border-[var(--border)] hover:bg-purple-500/10 hover:text-purple-600"
                    }`}
                  >
                    Nivel 3 (${Number(nivelesLimite.NIVEL_3 ?? 1500).toLocaleString("en-US")})
                  </button>

                  <button
                    type="button"
                    disabled={updatingLevel}
                    onClick={() => handleAjustarNivel(selected.id, "NIVEL_4")}
                    className={`col-span-2 py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      selected.nivelCredito === "NIVEL_4"
                        ? "bg-yellow-600 text-white border-yellow-600 shadow-sm"
                        : "bg-[var(--card)] text-[var(--muted-foreground)] border-[var(--border)] hover:bg-yellow-500/10 hover:text-yellow-600"
                    }`}
                  >
                    Nivel 4 (Oro / VIP - ${Number(nivelesLimite.NIVEL_4 ?? 3000).toLocaleString("en-US")})
                  </button>
                </div>
              </div>

              {/* Datos de Contacto */}
              <div className="p-3.5 bg-[var(--muted)]/20 rounded-2xl border border-[var(--border)] space-y-2 text-xs">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted-foreground)] block">
                  Información de Contacto
                </span>
                {selected.telefono && (
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[var(--muted-foreground)]"><Phone size={13} /> Teléfono:</span>
                    <span className="font-semibold text-[var(--foreground)]">{selected.telefono}</span>
                  </div>
                )}
                {selected.email && (
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[var(--muted-foreground)]"><Mail size={13} /> Email:</span>
                    <span className="font-semibold text-[var(--foreground)] truncate max-w-[180px]">{selected.email}</span>
                  </div>
                )}
                {selected.cedula && (
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[var(--muted-foreground)]"><User size={13} /> Cédula:</span>
                    <span className="font-mono font-semibold text-[var(--foreground)]">{selected.cedula}</span>
                  </div>
                )}
                {selected.ruc && (
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[var(--muted-foreground)]"><FileText size={13} /> RUC:</span>
                    <span className="font-mono font-semibold text-[var(--foreground)]">{selected.ruc}</span>
                  </div>
                )}
                {selected.direccion && (
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-[var(--muted-foreground)] shrink-0"><MapPin size={13} /> Dirección:</span>
                    <span className="text-right text-[var(--foreground)]">{selected.direccion}</span>
                  </div>
                )}
                {selected.notas && (
                  <div className="pt-2 border-t border-[var(--border)] text-[var(--muted-foreground)]">
                    <span className="font-semibold block mb-0.5">Notas:</span>
                    <p>{selected.notas}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Footer de Acciones del Modal */}
            <div className="p-4 sm:p-5 bg-[var(--muted)]/20 border-t border-[var(--border)] flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowMobileDetailModal(false)}
                className="w-1/3 sm:w-auto px-4 py-2.5 bg-[var(--card)] hover:bg-[var(--muted)] text-[var(--muted-foreground)] border border-[var(--border)] rounded-xl text-xs font-semibold transition-all text-center cursor-pointer"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowMobileDetailModal(false);
                  openEdit(selected);
                }}
                className="flex-1 sm:flex-none py-2.5 px-5 bg-[#0F172A] hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer min-h-[42px]"
              >
                <Edit2 size={14} />
                <span>Editar Cliente</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════ */}
      {/* VISTA 2: FIDELIZACIÓN & CLIENTES INACTIVOS (> 30 DÍAS) */}
      {/* ══════════════════════════════════════════════════════════════ */}
      {vista === 'INACTIVOS' && (
        <div className="space-y-5 animate-in fade-in duration-150">
          {/* Tarjetas KPI de Inactividad */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)] font-bold mb-1">
                <span>Total Inactivos</span>
                <Clock size={16} className="text-amber-500" />
              </div>
              <div className="text-2xl font-black text-amber-600">
                {inactivos.length} <span className="text-xs font-normal text-[var(--muted-foreground)]">clientes</span>
              </div>
              <p className="text-[10px] text-[var(--muted-foreground)] mt-1">Más de 30 días sin comprar</p>
            </div>

            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs text-amber-600 font-bold mb-1">
                <span>Inactividad Leve (30-60d)</span>
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400"></span>
              </div>
              <div className="text-2xl font-black text-[var(--foreground)]">
                {inactivos.filter(c => c.rangoInactividad === '30_A_60_DIAS').length}
              </div>
              <p className="text-[10px] text-[var(--muted-foreground)] mt-1">Fácil de recuperar con oferta</p>
            </div>

            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs text-orange-600 font-bold mb-1">
                <span>Inactividad Media (60-90d)</span>
                <span className="w-2.5 h-2.5 rounded-full bg-orange-500"></span>
              </div>
              <div className="text-2xl font-black text-[var(--foreground)]">
                {inactivos.filter(c => c.rangoInactividad === '60_A_90_DIAS').length}
              </div>
              <p className="text-[10px] text-[var(--muted-foreground)] mt-1">Requiere incentivo o descuento</p>
            </div>

            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs text-red-600 font-bold mb-1">
                <span>Inactividad Crítica (+90d)</span>
                <span className="w-2.5 h-2.5 rounded-full bg-red-500"></span>
              </div>
              <div className="text-2xl font-black text-red-500">
                {inactivos.filter(c => c.rangoInactividad === 'MAS_DE_90_DIAS').length}
              </div>
              <p className="text-[10px] text-[var(--muted-foreground)] mt-1">Riesgo alto de fuga de cliente</p>
            </div>
          </div>

          {/* Barra de Filtros de Inactividad */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-[var(--card)] border border-[var(--border)] rounded-2xl p-3 shadow-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-[var(--foreground)] flex items-center gap-1.5 mr-2">
                <Clock size={14} className="text-amber-500" /> Filtrar por Tiempo:
              </span>
              {(['TODOS', '30_A_60_DIAS', '60_A_90_DIAS', 'MAS_DE_90_DIAS'] as const).map((rango) => {
                const label = rango === 'TODOS' ? 'Todos los Inactivos' : rango === '30_A_60_DIAS' ? '30 a 60 días' : rango === '60_A_90_DIAS' ? '60 a 90 días' : 'Más de 90 días';
                const active = filtroRangoInactivo === rango;
                return (
                  <button
                    key={rango}
                    onClick={() => setFiltroRangoInactivo(rango)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
                      active
                        ? 'bg-amber-500 text-slate-900 border-amber-500 shadow-xs'
                        : 'bg-[var(--muted)]/40 border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <button
              onClick={loadInactivos}
              className="px-3 py-1.5 border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--muted)] text-[var(--foreground)] rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw size={13} />
              <span>Actualizar Diagnóstico</span>
            </button>
          </div>

          {/* Tabla de Inactivos */}
          {loadingInactivos ? (
            <div className="flex flex-col items-center justify-center p-16 text-[var(--muted-foreground)] bg-[var(--card)] border border-[var(--border)] rounded-2xl">
              <Loader2 className="animate-spin text-amber-500 mb-3" size={36} />
              <span className="text-xs font-bold">Calculando días de inactividad de clientes...</span>
            </div>
          ) : inactivosFiltrados.length === 0 ? (
            <div className="p-16 text-center text-[var(--muted-foreground)] bg-[var(--card)] border border-[var(--border)] rounded-2xl space-y-2">
              <Sparkles size={40} className="mx-auto text-emerald-500 mb-2" />
              <p className="text-sm font-bold text-[var(--foreground)]">¡Excelente! No hay clientes en este rango de inactividad</p>
              <p className="text-xs">Tus clientes están realizando compras de forma periódica y frecuente.</p>
            </div>
          ) : (
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl overflow-hidden shadow-sm">
              <div className="overflow-x-auto scrollbar-thin">
                <table className="w-full text-sm text-left min-w-[800px]">
                  <thead className="bg-[var(--muted)]/40 text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
                    <tr>
                      <th className="px-5 py-4">Cliente Deudor / Contacto</th>
                      <th className="px-5 py-4 text-center">Tiempo sin Compras</th>
                      <th className="px-5 py-4">Última Compra Registrada</th>
                      <th className="px-5 py-4 text-center">Nivel / Reputación</th>
                      <th className="px-5 py-4 text-right">Acción de Reactivación</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {inactivosFiltrados.map((c) => {
                      const rep = getClienteReputacion(c);
                      const badgeColor = c.diasSinComprar > 90
                        ? 'bg-red-500/10 text-red-600 border-red-500/20'
                        : c.diasSinComprar > 60
                        ? 'bg-orange-500/10 text-orange-600 border-orange-500/20'
                        : 'bg-amber-500/10 text-amber-700 border-amber-500/20';

                      return (
                        <tr key={c.id} className="hover:bg-[var(--muted)]/20 transition-colors">
                          <td className="px-5 py-4">
                            <div className="font-extrabold text-xs text-[var(--foreground)]">
                              {c.nombre} {c.apellido || ''}
                            </div>
                            <div className="flex items-center gap-2 text-[11px] text-[var(--muted-foreground)] mt-0.5">
                              {c.telefono ? (
                                <span className="flex items-center gap-1 font-mono text-emerald-600 font-semibold">
                                  <Phone size={11} /> {c.telefono}
                                </span>
                              ) : (
                                <span className="text-slate-400">Sin teléfono</span>
                              )}
                              {c.cedula && <span>· C.I: {c.cedula}</span>}
                            </div>
                          </td>

                          <td className="px-5 py-4 text-center">
                            <span className={`px-2.5 py-1 rounded-lg border text-xs font-black inline-flex items-center gap-1 ${badgeColor}`}>
                              <Clock size={12} />
                              <span>{c.diasSinComprar} días</span>
                            </span>
                            <span className="text-[10px] text-[var(--muted-foreground)] block mt-0.5">
                              {c.diasSinComprar > 60 ? `(~${Math.floor(c.diasSinComprar / 30)} meses)` : '(1 mes+)'}
                            </span>
                          </td>

                          <td className="px-5 py-4 text-xs text-[var(--muted-foreground)]">
                            {c.nuncaCompro ? (
                              <span className="text-slate-400 italic">Registrado el {new Date(c.ultimaCompraFecha).toLocaleDateString('es-EC')} (Sin compras)</span>
                            ) : (
                              <div>
                                <span className="font-bold text-[var(--foreground)] block">
                                  {new Date(c.ultimaCompraFecha).toLocaleDateString('es-EC', { year: 'numeric', month: 'short', day: 'numeric' })}
                                </span>
                                {c.ultimoMonto > 0 && (
                                  <span className="text-[10px] text-emerald-600 font-mono font-bold">
                                    Monto: ${c.ultimoMonto.toFixed(2)}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>

                          <td className="px-5 py-4 text-center">
                            <div className="inline-flex flex-col items-center gap-1">
                              <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${nivelColor(c.nivelCredito || "SIN_CREDITO")}`}>
                                {(c.nivelCredito || "SIN_CREDITO").replace("_", " ")}
                              </span>
                              <span className={`px-2 py-0.5 rounded text-[9px] border ${rep.badgeClass}`}>
                                {rep.label}
                              </span>
                            </div>
                          </td>

                          <td className="px-5 py-4 text-right">
                            <button
                              type="button"
                              onClick={() => abrirModalReactivacion(c)}
                              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold transition-all shadow-sm inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <MessageCircle size={14} />
                              <span>Reactivar por WhatsApp</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════ */}
      {/* VISTA 3: CAMPAÑAS PROMOCIONALES & CUPONES LIMITADOS            */}
      {/* ══════════════════════════════════════════════════════════════ */}
      {/* MODAL: REACTIVACIÓN DE CLIENTE INACTIVO POR WHATSAPP           */}
      {/* ══════════════════════════════════════════════════════════════ */}
      {showModalWhatsApp && clienteWhatsApp && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
             onMouseDown={(e) => { if (e.target === e.currentTarget) closeWhatsAppModal(); }}
             onClick={(e) => { if (e.target === e.currentTarget) closeWhatsAppModal(); }}>
          <div className="relative bg-[var(--card)] border-t sm:border border-[var(--border)] w-full max-w-lg rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col h-[92dvh] sm:h-auto max-h-[92dvh] sm:max-h-[88vh] animate-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="p-4 sm:p-6 pr-14 sm:pr-16 border-b border-[var(--border)] bg-[#0F172A] text-white flex justify-between items-center shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 sm:p-2.5 bg-white/10 backdrop-blur-sm rounded-2xl border border-white/10 text-emerald-400 font-bold shrink-0">
                  <MessageCircle size={20} />
                </div>
                <div className="min-w-0">
                  <h3 className="font-extrabold text-sm sm:text-base text-white tracking-tight truncate">Reactivación por WhatsApp</h3>
                  <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5 truncate">Cliente inactivo: {clienteWhatsApp.nombre} {clienteWhatsApp.apellido || ''}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeWhatsAppModal}
                className="absolute top-4 sm:top-5 right-4 sm:right-5 p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                aria-label="Cerrar modal"
              >
                <X size={18} />
              </button>
            </div>

            {/* Body */}
            <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
              {/* Info de inactividad */}
              <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl flex items-center justify-between text-xs text-amber-900 dark:text-amber-300 font-semibold">
                <span className="flex items-center gap-1.5">
                  <Clock size={13} /> Tiempo sin comprar: <strong>{clienteWhatsApp.diasSinComprar} días</strong>
                </span>
                <span className="font-mono text-emerald-600 font-bold">
                  Tel: {clienteWhatsApp.telefono || 'Sin número'}
                </span>
              </div>

              {/* Selector de Plantilla */}
              <div>
                <label className="block text-xs font-bold text-[var(--foreground)] mb-1.5">Seleccionar Enfoque Comercial (Venta al por Mayor):</label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => aplicarPlantilla('ABANDONO')}
                    className={`p-2.5 rounded-xl text-xs font-bold border transition-all text-left flex flex-col gap-0.5 ${
                      plantillaSeleccionada === 'ABANDONO'
                        ? 'bg-emerald-600 text-white border-transparent shadow-sm'
                        : 'bg-[var(--muted)]/30 border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    <span>📈 Lote Mayorista & Fidelidad</span>
                    <span className="text-[10px] font-normal opacity-80">Reactivar stock por docenas / 6 pares</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => aplicarPlantilla('DESCUENTO_6_PARES')}
                    className={`p-2.5 rounded-xl text-xs font-bold border transition-all text-left flex flex-col gap-0.5 ${
                      plantillaSeleccionada === 'DESCUENTO_6_PARES'
                        ? 'bg-emerald-600 text-white border-transparent shadow-sm'
                        : 'bg-[var(--muted)]/30 border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    <span>🔥 Curvas & Alta Rotación</span>
                    <span className="text-[10px] font-normal opacity-80">Margen superior para revender</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => aplicarPlantilla('NUEVA_COLECCION')}
                    className={`p-2.5 rounded-xl text-xs font-bold border transition-all text-left flex flex-col gap-0.5 ${
                      plantillaSeleccionada === 'NUEVA_COLECCION'
                        ? 'bg-emerald-600 text-white border-transparent shadow-sm'
                        : 'bg-[var(--muted)]/30 border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    <span>⚡ Cupos Limitados de Fábrica</span>
                    <span className="text-[10px] font-normal opacity-80">Descuento por volumen antes de reajuste</span>
                  </button>
                </div>
              </div>

              {/* Editor del Mensaje */}
              <div>
                <label className="block text-xs font-bold text-[var(--foreground)] mb-1">
                  Texto del Mensaje a Enviar (Personalizable):
                </label>
                <textarea
                  rows={4}
                  value={mensajeWhatsAppCustom}
                  onChange={(e) => setMensajeWhatsAppCustom(e.target.value)}
                  className="w-full p-3 bg-[var(--muted)]/30 border border-[var(--border)] rounded-xl text-xs font-medium focus:outline-none focus:border-emerald-600 resize-none leading-relaxed"
                />
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 sm:p-5 bg-[var(--muted)]/20 border-t border-[var(--border)] flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={closeWhatsAppModal}
                className="w-1/3 sm:w-auto px-4 py-2.5 border border-[var(--border)] rounded-xl text-xs font-semibold text-[var(--muted-foreground)] hover:bg-[var(--muted)] text-center transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={enviarWhatsAppInactivo}
                disabled={!clienteWhatsApp.telefono}
                className="flex-1 sm:flex-none px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer min-h-[42px]"
              >
                <Send size={14} />
                <span>Abrir Chat de WhatsApp</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════ */}
      {/* MODAL: CREAR NUEVA CAMPAÑA PROMOCIONAL / CUPÓN                 */}
      {/* ══════════════════════════════════════════════════════════════ */}
      {/* MODAL CREAR / EDITAR CLIENTE                                   */}
      {/* ══════════════════════════════════════════════════════════════ */}
      {(showCreate || (showEdit && selected)) && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
             onMouseDown={(e) => { if (e.target === e.currentTarget) safeDismissModal(closeClienteModal, isClienteFormDirty()); }}
             onClick={(e) => { if (e.target === e.currentTarget) safeDismissModal(closeClienteModal, isClienteFormDirty()); }}>
          <div className="relative bg-[var(--card)] border-t sm:border border-[var(--border)] w-full max-w-xl rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col h-[92dvh] sm:h-auto max-h-[92dvh] sm:max-h-[88vh] animate-in zoom-in-95 duration-150">
            <div className="p-4 sm:p-6 pr-14 sm:pr-16 border-b border-[var(--border)] bg-[#0F172A] text-white flex justify-between items-center shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 sm:p-2.5 bg-white/10 backdrop-blur-sm rounded-2xl border border-white/10 text-emerald-400 font-bold shrink-0">
                  <UserPlus size={20} />
                </div>
                <div className="min-w-0">
                  <h3 className="font-extrabold text-sm sm:text-base text-white tracking-tight truncate">{showCreate ? "Registrar Cliente" : "Editar Cliente"}</h3>
                  <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5 truncate">Gestión de datos de cliente, contacto y crédito</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => safeDismissModal(closeClienteModal, isClienteFormDirty())}
                className="absolute top-4 sm:top-5 right-4 sm:right-5 p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                title="Cerrar ventana"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={showCreate ? handleCreate : handleEdit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
              <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Lbl t="Nombres" req />
                  <input
                    type="text"
                    required
                    value={nombre}
                    onChange={(e) => setNombre(formatearNombres(e.target.value))}
                    placeholder="Ej. Juan Carlos"
                    className={INPUT}
                  />
                </div>
                <div>
                  <Lbl t="Apellidos" req />
                  <input
                    type="text"
                    required
                    value={apellido}
                    onChange={(e) => setApellido(formatearApellidos(e.target.value))}
                    placeholder="Ej. Pérez Gómez"
                    className={INPUT}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Lbl t="Teléfono Celular" req />
                  <input
                    type="tel"
                    required
                    value={telefono}
                    onPaste={(e) => {
                      const pasted = e.clipboardData?.getData("text") || "";
                      const digits = pasted.replace(/\D/g, "");
                      if (digits.startsWith("593") || digits.startsWith("00593")) {
                        e.preventDefault();
                        setTelefono(formatearTelefono(pasted));
                        if (telErr) setTelErr("");
                      }
                    }}
                    onChange={(e) => {
                      const val = formatearTelefono(e.target.value);
                      setTelefono(val);
                      if (telErr) setTelErr("");
                    }}
                    placeholder="0991234567 (10 dígitos)"
                    className={`${INPUT} ${telErr ? "border-red-400 focus:border-red-400" : ""}`}
                  />
                  {telErr && <p className="text-[10px] text-red-400 mt-1 font-medium">{telErr}</p>}
                </div>
                <div>
                  <Lbl t="Email (Minúsculas)" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(formatearEmail(e.target.value))}
                    placeholder="ej. juan@correo.com"
                    className={INPUT}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Lbl t="Tipo de Documento de Identificación" />
                <div className="grid grid-cols-3 gap-2">
                  {(["CEDULA", "RUC", "PASAPORTE"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => { setTipoDoc(t); setDocErr(""); }}
                      className={`py-2 px-3 text-xs font-bold rounded-xl border transition-all ${
                        tipoDoc === t
                          ? "bg-[#0F172A] text-white border-[#0F172A] shadow-sm"
                          : "bg-[var(--muted)]/40 text-[var(--muted-foreground)] border-[var(--border)] hover:bg-[var(--muted)]"
                      }`}
                    >
                      {t === "CEDULA" ? "Cédula" : t === "RUC" ? "RUC" : "Pasaporte / Extranjero"}
                    </button>
                  ))}
                </div>
                <div>
                  <input
                    type="text"
                    maxLength={tipoDoc === "CEDULA" ? 10 : tipoDoc === "RUC" ? 13 : 20}
                    value={numDoc}
                    onChange={(e) => {
                      let val = e.target.value;
                      if (tipoDoc === "CEDULA" || tipoDoc === "RUC") {
                        val = val.replace(/\D/g, '');
                      }
                      setNumDoc(val);
                      if (docErr) setDocErr("");
                    }}
                    placeholder={
                      tipoDoc === "CEDULA"
                        ? "10 dígitos de la Cédula (ej. 1801234567)"
                        : tipoDoc === "RUC"
                        ? "13 dígitos del RUC (Cédula + 001)"
                        : "Número de pasaporte o ID extranjero"
                    }
                    className={`${INPUT} ${docErr ? "border-red-400 focus:border-red-400" : ""}`}
                  />
                  {docErr && <p className="text-[10px] text-red-400 mt-1 font-medium">{docErr}</p>}
                </div>
              </div>
              <div>
                <Lbl t="Dirección" />
                <input
                  type="text"
                  value={direccion}
                  onChange={(e) => setDireccion(e.target.value)}
                  onBlur={() => setDireccion(formatearDireccion(direccion))}
                  placeholder="Ej. Av. Principal 123 y Rocafuerte"
                  className={INPUT}
                />
              </div>
              <div>
                <Lbl t="Notas" />
                <textarea
                  value={notas}
                  onChange={(e) => setNotas(e.target.value)}
                  rows={2}
                  placeholder="Observaciones del cliente..."
                  className={`${INPUT} resize-none`}
                />
              </div>

              {/* Sección Opcional: Saldo Anterior / Deuda Previa al crear o editar cliente */}
              {(showCreate || showEdit) && (
                <div className="pt-2 border-t border-[var(--border)]">
                  <div className="bg-amber-500/5 dark:bg-amber-500/10 border border-amber-500/20 rounded-2xl p-3.5 space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={tieneDeudaAnterior}
                          onChange={(e) => setTieneDeudaAnterior(e.target.checked)}
                          className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500 cursor-pointer"
                        />
                        <span className="flex items-center gap-1.5">
                          <DollarSign size={14} className="text-amber-600" />
                          {showCreate ? "¿Tiene saldo o deuda anterior pendiente?" : "¿Agregar saldo o deuda pendiente a este cliente?"}
                        </span>
                      </label>
                      <span className="text-[10px] font-bold px-2 py-0.5 bg-amber-500/15 text-amber-700 dark:text-amber-400 rounded-full border border-amber-500/20">
                        Opcional
                      </span>
                    </div>

                    {tieneDeudaAnterior && (
                      <div className="space-y-3 pt-2 border-t border-amber-500/15 animate-in fade-in duration-150">
                        <div>
                          <label className="block text-[10px] font-bold text-amber-900 dark:text-amber-300 uppercase tracking-wider mb-1">
                            Monto del Saldo / Deuda ($ USD) <span className="text-red-500">*</span>
                          </label>
                          <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-amber-700 dark:text-amber-400">$</span>
                            <input
                              type="text"
                              inputMode="decimal"
                              placeholder="0.00"
                              value={deudaAnteriorMonto}
                              onChange={(e) => {
                                let val = e.target.value.replace(',', '.').replace(/[^0-9.]/g, '');
                                const parts = val.split('.');
                                if (parts.length > 2) val = parts[0] + '.' + parts.slice(1).join('');
                                if (val.length > 1 && val.startsWith('0') && val[1] !== '.') {
                                  val = val.replace(/^0+/, '') || '0';
                                }
                                setDeudaAnteriorMonto(val);
                              }}
                              className="w-full pl-7 pr-3 py-2 bg-[var(--card)] border border-amber-500/30 rounded-xl text-xs font-bold focus:outline-none focus:border-amber-600 transition-colors"
                              required={tieneDeudaAnterior}
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-amber-900 dark:text-amber-300 uppercase tracking-wider mb-1">
                            Concepto / Especificación del Saldo <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="text"
                            placeholder="Ej. Saldo anterior pendiente, Libreta de pedidos previa..."
                            value={deudaAnteriorConcepto}
                            onChange={(e) => setDeudaAnteriorConcepto(e.target.value)}
                            className="w-full px-3 py-2 bg-[var(--card)] border border-amber-500/30 rounded-xl text-xs font-medium focus:outline-none focus:border-amber-600 transition-colors"
                            required={tieneDeudaAnterior}
                          />
                          {/* Sugerencias Rápidas */}
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {[
                              'Saldo anterior pendiente',
                              'Arrastre de libreta comercial',
                              'Nota manual previa',
                              'Cheque / pagaré anterior',
                            ].map((sug) => (
                              <button
                                key={sug}
                                type="button"
                                onClick={() => setDeudaAnteriorConcepto(sug)}
                                className="px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-white/70 dark:bg-slate-800/80 border border-amber-500/20 text-amber-900 dark:text-amber-200 hover:bg-amber-500/20 transition-all cursor-pointer"
                              >
                                + {sug}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] font-bold text-amber-900 dark:text-amber-300 uppercase tracking-wider mb-1">
                              Fecha y Hora de Registro
                            </label>
                            <input
                              type="datetime-local"
                              value={deudaAnteriorFechaEmision}
                              onChange={(e) => setDeudaAnteriorFechaEmision(e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-[var(--card)] border border-amber-500/30 rounded-xl text-xs font-medium focus:outline-none focus:border-amber-600"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-amber-900 dark:text-amber-300 uppercase tracking-wider mb-1">
                              Fecha Vencimiento
                            </label>
                            <input
                              type="date"
                              value={deudaAnteriorFechaVencimiento}
                              onChange={(e) => setDeudaAnteriorFechaVencimiento(e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-[var(--card)] border border-amber-500/30 rounded-xl text-xs font-medium focus:outline-none focus:border-amber-600"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-amber-900 dark:text-amber-300 uppercase tracking-wider mb-1">
                            Observación / Respaldo (Opcional)
                          </label>
                          <input
                            type="text"
                            placeholder="Ej. Anotación en libreta #4 pág 12"
                            value={deudaAnteriorNotas}
                            onChange={(e) => setDeudaAnteriorNotas(e.target.value)}
                            className="w-full px-3 py-1.5 bg-[var(--card)] border border-amber-500/30 rounded-xl text-xs font-medium focus:outline-none focus:border-amber-600"
                          />
                        </div>

                        <p className="text-[10px] text-amber-800 dark:text-amber-300/80 leading-tight">
                          💡 Al guardar, este saldo se ingresará automáticamente a la <strong>Gestión de Cobros & Crédito</strong> para su control y seguimiento.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}

                {error && (
                  <div className="flex items-center gap-2 p-3 bg-red-500/10 border border-red-500/20 text-red-400 text-xs rounded-xl">
                    <AlertCircle size={14} /> {error}
                  </div>
                )}
              </div>

              <div className="p-4 sm:p-5 bg-[var(--muted)]/20 border-t border-[var(--border)] flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => safeDismissModal(closeClienteModal, isClienteFormDirty())}
                  className="w-1/3 sm:w-auto px-4 py-2.5 border border-[var(--border)] rounded-xl text-xs font-semibold text-[var(--muted-foreground)] hover:bg-[var(--muted)] text-center transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 sm:flex-none px-5 py-2.5 bg-[#0F172A] hover:bg-slate-800 text-white font-bold text-xs rounded-xl transition-all shadow-sm disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer min-h-[42px]"
                >
                  {saving ? <><Loader2 size={16} className="animate-spin" />Guardando...</> : <><CheckCircle size={16} />{showCreate ? "Registrar Cliente" : "Guardar Cambios"}</>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Confirmación UI (Reemplaza confirm nativo) */}
      <ConfirmModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        message={confirmModal.message}
        confirmText={confirmModal.confirmText}
        cancelText={confirmModal.cancelText}
        danger={confirmModal.danger}
        onConfirm={confirmModal.onConfirm}
        onCancel={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
      />

      {/* Modal de cambios sin guardar */}
      <UnsavedChangesModal
        isOpen={showDiscardModal}
        detail={{ hasChanges: true, sectionName: "el formulario actual" }}
        onStay={() => setShowDiscardModal(false)}
        onDiscardAndLeave={() => {
          setShowDiscardModal(false);
          if (pendingCloseRef.current) { pendingCloseRef.current(); pendingCloseRef.current = null; }
        }}
      />
    </div>
  );
}
