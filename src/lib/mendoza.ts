// Generado por scripts/mendoza-localidades.mjs: no editar a mano.
// Departamentos de Mendoza, con el código postal de la cabecera y los km por ruta (aproximados) de cada localidad hasta la
// sucursal que despacha más cerca (Casa Central o Luján de Cuyo).
export interface Departamento { nombre: string; cp: string; localidades: Record<string, number> }

export const DEPARTAMENTOS: Departamento[] = [
  { nombre: 'Capital', cp: '5500', localidades: { 'Ciudad de Mendoza': 2 } },
  { nombre: 'Godoy Cruz', cp: '5501', localidades: { 'Gobernador Benegas': 8, 'Godoy Cruz': 8 } },
  { nombre: 'Guaymallén', cp: '5519', localidades: { 'Bermejo': 6, 'Buena Nueva': 13, 'Capilla del Rosario': 12, 'Colonia Segovia': 13, 'Dorrego': 6, 'El Sauce': 11, 'General Belgrano': 5, 'Guaymallén': 8, 'Jesús Nazareno': 11, 'La Primavera': 23, 'Las Cañas': 6, 'Los Corralitos': 21, 'Nueva Ciudad': 5, 'Pedro Molina': 2, 'Puente de Hierro': 20, 'Rodeo de la Cruz': 14, 'San José': 3, 'Villa Nueva': 9 } },
  { nombre: 'Las Heras', cp: '5539', localidades: { 'Blanco Encalada': 22, 'Capdevila': 8, 'El Algarrobal': 10, 'El Borbollón': 13, 'El Challao': 9, 'El Plumerillo': 6, 'El Resguardo': 6, 'El Zapallar': 4, 'Jocolí': 41, 'La Cieneguita': 4, 'Las Cuevas': 188, 'Las Heras': 5, 'Los Penitentes': 167, 'Panquehuá': 4, 'Polvaredas': 145, 'Puente del Inca': 174, 'Punta de Vacas': 158, 'Uspallata': 104 } },
  { nombre: 'Luján de Cuyo', cp: '5507', localidades: { 'Agrelo': 18, 'Anchoris': 41, 'Cacheuta': 35, 'Carrodilla': 4, 'Chacras de Coria': 5, 'Costa Flores': 16, 'El Carrizal': 45, 'El Salto': 61, 'La Puntilla': 5, 'Las Compuertas': 21, 'Las Vegas': 66, 'Luján de Cuyo': 9, 'Mayor Drummond': 8, 'Perdriel': 13, 'Potrerillos': 53, 'Ugarteche': 28, 'Vallecitos': 78, 'Vistalba': 14 } },
  { nombre: 'Maipú', cp: '5515', localidades: { 'Barrancas': 21, 'Coquimbito': 14, 'Cruz de Piedra': 12, 'El Pedregal': 22, 'Fray Luis Beltrán': 24, 'General Gutiérrez': 9, 'Luzuriaga': 8, 'Maipú': 9, 'Rodeo del Medio': 22, 'Russell': 10, 'San Roque': 32, 'Villa Teresa': 28 } },
  { nombre: 'Lavalle', cp: '5533', localidades: { '3 de Mayo': 32, 'Costa de Araujo': 52, 'El Paramillo': 45, 'El Vergel': 26, 'Ingeniero Gustavo André': 66, 'Jocolí': 41, 'Jocolí Viejo': 27, 'Las Violetas': 26, 'Villa Tulumaya': 34 } },
  { nombre: 'San Martín', cp: '5570', localidades: { 'Alto Salvador': 45, 'Alto Verde': 54, 'Buen Orden': 49, 'Chapanay': 46, 'Chivilcoy': 47, 'El Espino': 52, 'El Ramblón': 64, 'Montecaseros': 54, 'Nueva California': 60, 'Palmira': 37, 'San Martín': 47, 'Tres Porteñas': 62 } },
  { nombre: 'Junín', cp: '5573', localidades: { 'Ingeniero Giagnoni': 53, 'Junín': 44, 'La Colonia': 46, 'Los Barriales': 34, 'Medrano': 49, 'Phillips': 56, 'Rodríguez Peña': 36 } },
  { nombre: 'Rivadavia', cp: '5577', localidades: { 'Andrade': 48, 'Cuadro Ortega': 69, 'El Mirador': 71, 'La Central': 73, 'La Esperanza': 78, 'La Florida': 67, 'La Libertad': 56, 'Los Árboles': 45, 'Los Campamentos': 66, 'Medrano': 48, 'Mundo Nuevo': 51, 'Reducción de Abajo': 51, 'Rivadavia': 53, 'Santa María de Oro': 57 } },
  { nombre: 'Santa Rosa', cp: '5596', localidades: { 'La Dormida': 106, 'Las Catitas': 91, 'Santa Rosa': 82 } },
  { nombre: 'La Paz', cp: '5590', localidades: { 'Desaguadero': 179, 'La Paz': 141, 'Villa Antigua': 138 } },
  { nombre: 'Tupungato', cp: '5561', localidades: { 'Anchoris': 41, 'Cordón del Plata': 81, 'El Peral': 88, 'El Zampal': 84, 'Gualtallary': 96, 'La Arboleda': 80, 'La Carrera': 74, 'San José': 58, 'Tupungato': 84, 'Villa Bastias': 83 } },
  { nombre: 'Tunuyán', cp: '5560', localidades: { 'Campo Los Andes': 93, 'Colonia Las Rosas': 78, 'El Algarrobo': 82, 'El Manzano': 109, 'Los Árboles': 99, 'Los Sauces': 86, 'Tunuyán': 70, 'Villa Seca': 89, 'Vista Flores': 87 } },
  { nombre: 'San Carlos', cp: '5569', localidades: { 'Chilecito': 106, 'Eugenio Bustos': 93, 'La Consulta': 92, 'Pareditas': 112, 'San Carlos': 93, 'Villa El Chacón': 90 } },
  { nombre: 'San Rafael', cp: '5600', localidades: { '25 de Mayo': 214, 'Cañada Seca': 251, 'Capitán Montoya': 210, 'Cuadro Benegas': 217, 'Cuadro Nacional': 229, 'El Algarrobal': 242, 'El Nihuil': 273, 'El Sosneado': 262, 'El Tropezón': 236, 'Goudge': 246, 'Jaime Prats': 282, 'La Llave Nueva': 255, 'Las Malvinas': 260, 'Los Reyunos': 237, 'Monte Comán': 241, 'Punta del Agua': 381, 'Rama Caída': 233, 'Real del Padre': 271, 'Salto de las Rosas': 242, 'San Rafael': 223, 'Villa Atuel': 277, 'Villa Atuel Norte': 261 } },
  { nombre: 'General Alvear', cp: '5620', localidades: { 'Bowen': 308, 'Carmensa': 311, 'El Algarrobal': 425, 'General Alvear': 290, 'Los Compartos': 292 } },
  { nombre: 'Malargüe', cp: '5613', localidades: { 'Agua Escondida': 463, 'Las Leñas': 329, 'Los Molles': 311, 'Malargüe': 311 } },
];
