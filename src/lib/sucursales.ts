// Sucursales de Samaco. Las usan el sitio (página Sucursales, footer) y el checkout propio (dónde retira el cliente;
// la API valida el id contra esta lista).
import { WHATSAPP_VISIBLE } from '../contacto.js';

export const SUCURSALES = [
  {
    id: 'central',
    name: 'Casa Central',
    address: 'Ciudad de Mendoza',
    phone: WHATSAPP_VISIBLE,
    hours: 'Lun–Vie 8:00–18:00 / Sáb 8:00–13:00',
    email: 'central@samacoonline.com.ar',
    mapUrl: 'https://maps.app.goo.gl/67mCwa9A3cpLL5P7A',
    icon: '🏢',
    color: 'bg-[#1B4F8C]',
    description: 'Sede principal con el mayor showroom y stock. Equipo de asesores técnicos especializados.',
    features: ['Showroom 800m²', 'Estacionamiento propio', 'Asesoramiento técnico', 'Acopio de materiales'],
  },
  {
    id: 'lujan',
    name: 'Luján de Cuyo',
    address: 'Acceso Sur (lateral este), Carrodilla, Luján de Cuyo',
    phone: WHATSAPP_VISIBLE,
    hours: 'Lun–Vie 8:00–18:00 / Sáb 8:00–13:00',
    email: 'lujan@samacoonline.com.ar',
    mapUrl: 'https://maps.app.goo.gl/MVVnYhWcSxibKigC9',
    icon: '🏗️',
    color: 'bg-emerald-600',
    description: 'Especializada en obra gruesa y materiales pesados. Logística de entrega en zona sur.',
    features: ['Grandes volúmenes', 'Entrega zona sur', 'Hormigón elaborado', 'Autoelevador'],
  },
  {
    id: 'instalaciones',
    name: 'Samaco Instalaciones',
    address: 'Mayor Drummond, Luján de Cuyo',
    phone: WHATSAPP_VISIBLE,
    hours: 'Lun–Vie 8:00–18:00 / Sáb 9:00–13:00',
    email: 'instalaciones@samacoonline.com.ar',
    mapUrl: 'https://maps.app.goo.gl/U5KZ17fJMqZrybPK8',
    icon: '🔧',
    color: 'bg-[#E8593C]',
    description: 'Todo en plomería, electricidad y calefacción. Instaladores matriculados disponibles.',
    features: ['Plomería y sanitarios', 'Electricidad', 'Calefacción y AC', 'Instaladores matriculados'],
  },
];

export const sucursalPorId = (id?: string) => SUCURSALES.find((s) => s.id === id);
