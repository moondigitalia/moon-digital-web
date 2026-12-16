// FRASES QUE PUEDE DECIR LA VOZ DE LOS CUESTIONARIOS (25-nov-2026).
// Solo las frases de esta lista se pueden convertir en voz: así nadie de fuera puede gastar créditos
// pidiendo frases inventadas. Cada cuestionario tiene su grupo; cada frase, su id.
//
// "mostrar" es lo que se lee en pantalla. Lo que se escucha sale de "mostrar" cambiando las palabras
// de PRONUNCIAR (en pantalla dice "Dentxlife" y la voz dice "Dent for Life") y, si la frase trae
// "decir", también esos cambios solo para esa frase (por ejemplo horas: "7:30" se dice "siete y media").
// "toma" sube de 1 en 1 cuando una grabación sale mal y se quiere otra: la vieja deja de usarse.
// Regla de Kid: ninguna frase pasa de 4 renglones en un celular chico (unas 100 letras).

// Voz de Jason (MOON Digital): "Bryan Locutor", la misma de su agente en ElevenLabs.
const VOZ_JASON = 'hEKEQC93QpOYMa6WuwWp';
// Voz de Qualipig: la de la presentación de embajadores (8-dic-2026).
const VOZ_QUALIPIG = 'qWWAqFomnJ99VwQLREfT';

// Cómo debe decir la voz ciertas palabras (Kid las aprobó escuchándolas, 25-nov-2026).
const PRONUNCIAR = {
  'MOON Digital': 'Mun Díyital',
  'Dentxlife': 'Dent for Life',
};

const f = (mostrar, extra) => Object.assign({ toma: 1, mostrar }, extra || {});

const CATALOGO = {
  dentxlife: {
    voz: VOZ_JASON,
    frases: {
      '01': f('Hola, Doctora. Soy Jason, de MOON Digital. Gracias por tu confianza.', { toma: 2 }),
      '02': f('Con tus respuestas preparamos la recepcionista de Dentxlife. Si alguna no la sabes, no pasa nada.'),
      '03': f('¿Cuál es la dirección? Agrega referencias y si hay estacionamiento.'),
      '04': f('¿Tienes página web, Instagram o Facebook? Pega los links aquí.'),
      '05': f('¿Quiénes atienden en tu consultorio? Escribe nombre y especialidad de cada uno.'),
      '06': f('¿Qué días abres?'),
      '07': f('Nos dijiste que atiendes de 11 a 1 y de 4 a 7:30. ¿Es igual esos días?',
        { decir: { 'de 11 a 1 y de 4 a 7:30': 'de once a una y de cuatro a siete y media' } }),
      '08': f('¿Cuál es tu nombre completo o el nombre fiscal del consultorio? Es para tu aviso de privacidad.'),
      '09': f('¿Qué tratamientos haces? Puedes marcar varios.'),
      '10': f('¿Cuánto dura la primera cita, la de valoración?'),
      '11': f('¿Y cuánto dura una cita de seguimiento?'),
      '12': f('¿La valoración tiene costo?'),
      '13': f('Si un paciente pregunta precios, ¿qué quieres que diga tu recepcionista?'),
      '14': f('¿Qué formas de pago aceptas?'),
      '15': f('¿Das factura?'),
      '16': f('¿Aceptas seguros dentales?'),
      '17': f('Hoy, ¿dónde anotas tus citas? Las pasamos a tu agenda nueva.'),
      '18': f('¿Tu recepcionista agenda sola, o aparta la cita y tú la confirmas?'),
      '19': f('Si alguien quiere cambiar o cancelar su cita, ¿qué hace tu recepcionista?'),
      '20': f('¿Alguien te cubre las urgencias cuando no estás? Escribe su nombre y teléfono.'),
      '21': f('Si llama alguien con dolor fuerte, hinchazón o sangrado, ¿qué hace tu recepcionista?'),
      '21b': f('¿A qué número te la pasamos? De preferencia, tu celular personal.'),
      '22': f('Tu recepcionista nunca da diagnósticos. ¿Hay algo más que nunca deba decir?'),
      '23': f('¿Qué es lo que más te preguntan tus pacientes, y cómo lo contestas?'),
      '24': f('¿Desde qué día y hasta qué día cierra el consultorio por vacaciones?'),
      '25': f('Mientras no estás, ¿tu recepcionista agenda para tu regreso o solo toma recados?'),
      '26': f('¿Te gustó la voz de Sofía, la que escuchaste?'),
      '26b': f('¿Cómo quieres que se llame tu recepcionista?'),
      '27': f('¿Cómo trata a tus pacientes: de usted o de tú?'),
      '28': f('¿Cómo quieres que suene?'),
      '29': f('¿Qué idiomas habla?'),
      '30': f('¿A qué número llaman tus pacientes?'),
      '31': f('¿De qué compañía es ese número?'),
      '32': f('En ese número, ¿usas WhatsApp Business o WhatsApp normal?'),
      '33': f('Hoy, ¿quién contesta las llamadas?'),
      '34': f('¿A qué WhatsApp te mandamos los avisos de citas?'),
      '35': f('¿Cuándo te avisamos? Todo queda guardado también en tu panel.'),
      '35b': f('¿A qué hora te mandamos el resumen del día?'),
      '36': f('¿Cuál es tu correo? Con él entras a tu panel.'),
      '37': f('¿Alguien más ve tu panel?'),
      '38': f('¿Hay algo que no te preguntamos, o algo que quieras preguntarnos?'),
      '39': f('Listo, Doctora. Gracias por tu tiempo. Ya nos llegaron tus respuestas.'),
      'otro': f('Escribe cuál es el otro, por favor.'),
    },
  },

  // Cuestionario para conocer el día a día de un broker hipotecario (16-dic-2026). Voz de Qualipig,
  // la misma de la presentación de embajadores. La frase 04 le enseña a dejar notas de voz.
  mauricio: {
    voz: VOZ_QUALIPIG,
    // Más tranquila que en la presentación (Daniel, 16-dic-2026: "demasiado eufórica"): más estable, sin exagerar, un poco más lenta.
    ajustes: { stability: 0.8, similarity_boost: 0.75, style: 0, use_speaker_boost: true, speed: 0.95 },
    pausas: true, // un respiro corto entre oración y oración (ver PAUSAS en api/voz.js)
    frases: {
      '01': f('Hola, Mauricio. Somos MOON Digital. Antes de proponerte algo, queremos entender tu día a día: el experto eres tú. Son unos 15 minutos y no hay respuestas correctas.'),
      '04': f('Puedes contestar escribiendo o con una nota de voz: pica el micrófono, habla con calma y vuelve a picarlo.'),
      '10': f('¿Cómo está formada tu oficina hoy?'),
      '11': f('Más o menos, ¿cuántos créditos cierras al mes? Aproximado está perfecto.'),
      '12': f('¿Con cuántos bancos trabajas normalmente?'),
      '13': f('¿De dónde te llegan casi siempre tus clientes? Puedes marcar varios.'),
      '14': f('En una semana normal, ¿en qué se te va más tiempo? Puedes marcar varios.'),
      '15': f('Y si solo pudieras quitarte una de esas, ¿cuál sería?'),
      '16': f('Esta es la más importante. Si prefieres, contéstala con una nota de voz.'),
      '17': f('Cuéntanos tu último crédito de principio a fin. ¿Cuánto tardó y qué fue lo más tardado?'),
      '18': f('¿En qué momento se te caen más operaciones?'),
      '19': f('De cada 10 personas que te buscan, ¿cuántas todavía no pueden sacar su crédito?'),
      '20': f('¿Y qué pasa normalmente con esas personas?'),
      '21': f('¿Qué usas hoy para trabajar? Puedes marcar varios.'),
      '21b': f('¿Qué plataforma usas?'),
      '22': f('¿Has pagado alguna herramienta para tu trabajo? ¿Cuál, y por qué la sigues o la dejaste?'),
      '23': f('¿Cómo te enteras cuando un banco cambia sus reglas o sus promociones?'),
      '24': f('Cuando platicas con otros brokers, ¿de qué se quejan más?', { decir: { 'brokers': 'brókers' } }),
      '25': f('¿Tienes relación con otros brokers o asesores de tu medio?', { decir: { 'brokers': 'brókers' } }),
      '26': f('¿Qué es lo que más te preguntan, o lo que más les preocupa, a tus clientes?'),
      '27': f('¿Qué parte de tu trabajo disfrutas más, y solo tú puedes hacer?'),
      '28': f('Si mañana una parte de tu trabajo se hiciera sola, ¿cuál escogerías?'),
      '29': f('¿Te gustaría platicar 20 minutos y ver juntos un crédito real, sin datos de tu cliente?'),
      '30': f('¿Hay algo que no te preguntamos, o algo que quieras preguntarnos?'),
      '31': f('Gracias, Mauricio. Ya nos llegó todo. Lo revisamos con calma y te buscamos.'),
      'otro': f('Escribe cuál es el otro, por favor.'),
    },
  },
};

module.exports = { CATALOGO, PRONUNCIAR };
