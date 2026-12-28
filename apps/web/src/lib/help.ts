import type { Role } from "@escolar/shared";
import { FAMILY_GUIDE_EN } from "./help-en";
import type { Locale } from "./i18n";

/**
 * Manuales de uso por cargo. Se muestran en «Ayuda» y se pueden imprimir. Los nombres de botones y
 * pantallas van entre comillas tal como aparecen en el panel.
 */

export interface HelpSection {
  title: string;
  steps: string[];
  tip?: string;
}

export interface HelpGuide {
  key: string;
  title: string;
  intro: string;
  roles: Role[];
  sections: HelpSection[];
}

const FIRST_LOGIN: HelpSection = {
  title: "Entrar por primera vez",
  steps: [
    "Abre la dirección de la plataforma en el navegador del teléfono o la computadora.",
    "Escribe tu usuario (el personal: la inicial de tu nombre y tu primer apellido, por ejemplo «lpaz»), tu número de identidad o tu correo, y la contraseña temporal que te entregaron en papel.",
    "La plataforma te pide elegir una contraseña nueva: al menos 10 caracteres, con una letra mayúscula y un número, en la combinación que quieras. Desde ahí entras siempre con ella.",
    "Si olvidas la contraseña, pide a quien te dio el acceso una «Nueva contraseña temporal».",
    "Entrar con Google o Microsoft (si aparece el botón): entra una vez con tu usuario y contraseña, y en «Configuración» → «Entrar con Google o Microsoft» toca «Conectar». Desde ahí, en la pantalla de entrada toca «Continuar con Google» o «Continuar con Microsoft». Si tu correo en CONECTA es tu Gmail o el correo del colegio en Google o Microsoft 365, se conecta sola la primera vez. En la app de Android se entra con la contraseña y la huella.",
    "Cada pestaña del navegador tiene su propia sesión: si abres una pestaña nueva y escribes o pegas la dirección de CONECTA, aparece la pantalla de entrada para entrar con cualquier usuario (por ejemplo, para mostrar CONECTA como dirección y como familia a la vez). También lo hace «Abrir otra cuenta», al fondo del menú. Lo que abres desde un enlace de CONECTA (un recibo, un archivo) sigue con tu cuenta.",
    "En la app de Android, después de entrar te ofrece «Activar huella». La próxima vez toca «Entrar con huella». Para quitarla: en la pantalla de entrada, «quitar la huella de este teléfono».",
  ],
  tip: "Tras 5 intentos fallidos la cuenta se bloquea 15 minutos. Si la sesión queda sin usar 30 minutos, se cierra sola para todos (personal, familias y alumnos), aunque hayas cerrado la app o la pestaña; si la tienes abierta, avisa 2 minutos antes. En el celular vuelves a entrar con tu huella. Es para proteger los datos de los alumnos.",
};

const CALENDAR: HelpSection = {
  title: "Calendario escolar: feriados y vacaciones",
  steps: [
    "En «Calendario escolar», agrega cada feriado (un solo día) y cada período de vacaciones (desde y hasta).",
    "Esos días no se pide asistencia y ninguna clase aparece «sin maestro», aunque haya licencias.",
    "Una semana entera sin clases no pide planificación: nada queda atrasado. Si solo un día es feriado, el asistente de planificación lo deja fuera.",
    "Las familias ven los próximos días sin clases en el portal.",
    "Funciona igual con el año de febrero a noviembre o con el de septiembre a junio (colegios bilingües).",
  ],
  tip: "Lo marcan la secretaría y la dirección; el resto del personal solo lo consulta.",
};

const DOCUMENTS: HelpSection = {
  title: "Documentos: circulares, actas e informes",
  steps: [
    "En «Documentos», elige una plantilla: circular a padres, acta de reunión, informe, oficio, constancia, finiquito de graduación, listado o documento en blanco. Ya trae el nombre del centro y la fecha.",
    "Escribe como en Word: títulos, negrita, listas y tablas (botón «Tabla»; con el cursor dentro, «+ Fila», «+ Columna» o «Unir» celdas).",
    "Toca «Guardar» (o Ctrl+S). En «Lo pueden ver» eliges si es solo tuyo o lo ve todo el personal.",
    "«Descargar Word» baja el archivo .docx con el membrete del centro; «Imprimir o PDF» abre la hoja lista para imprimir o guardar en PDF.",
    "De un documento que compartió otra persona puedes «Hacer una copia» para usarlo como formato.",
  ],
  tip: "Solo quien escribe un documento lo puede cambiar o borrar.",
};

const LIBRARY: HelpSection = {
  title: "Biblioteca: libros, guías y enlaces",
  steps: [
    "En «Biblioteca», toca «Agregar material». «Subir archivo» acepta PDF, Word, Excel y PowerPoint (hasta 80 MB, un libro escaneado entra); «Agregar enlace», una página como Educatrachos o un video.",
    "Elige el grado y la materia (o «Todo el centro») y quién lo puede ver: «Solo el personal» o «Personal y familias». Hay que elegirlo siempre: una guía con respuestas no debe llegar a las familias por descuido.",
    "Las familias ven solo lo de los grados de sus hijos y lo que es para todo el centro.",
    "Los PDF se leen ahí mismo con «Leer» (también en el teléfono y en la app); Word, Excel y PowerPoint se descargan.",
    "Con «Guardar para leer sin internet» el libro queda en el teléfono y se abre aunque no haya señal.",
  ],
  tip: "Solo quien lo subió, la dirección o la coordinación pueden quitar un material. Al cerrar sesión, los libros guardados se borran del teléfono.",
};

const CLASSROOM: HelpSection = {
  title: "Aula virtual: temas, tareas, exámenes y foro",
  steps: [
    "En «Aula virtual» toca una de tus clases: es su página, la que ven tus alumnos y sus familias.",
    "«Nuevo tema»: escribe la explicación y después «Agregar video, enlace o archivo»: un video de YouTube se ve ahí mismo; también guías en PDF, Word, PowerPoint o fotos de la pizarra. Con las flechas ordenas los temas.",
    "«Clase en línea»: pega el enlace de Meet, Zoom o Jitsi y cuándo es; tus alumnos entran con «Entrar a la clase».",
    "«Nueva tarea»: instrucciones, fecha de entrega y, si lleva nota, su valor y el parcial. Se crea sola su columna en tu cuaderno. Elige cuándo la ven los alumnos: «Publicar ahora», «Programar fecha y hora» o «Guardar sin publicar» (la publicas después editándola).",
    "Al abrir una tarea ves primero a quienes entregaron (marcados «Entregó»); «Toda la sección» muestra también a quienes faltan. Abre lo que mandaron y pon la nota con un comentario: cae en la libreta.",
    "«Revisar uno por uno» (en la tarea) te muestra una entrega a la vez: pon la nota (Enter guarda) y «Guardar y seguir» pasa al siguiente alumno. Tus «Comentarios frecuentes» se ponen con un toque; «+ Guardar este comentario» agrega el que acabas de escribir.",
    "«Nuevo examen»: elige cuándo abre y cierra, el tiempo para resolverlo y su valor. Agrega preguntas de selección múltiple, verdadero o falso (se califican solas) o abiertas (las revisas tú) y toca «Publicar examen». En las abiertas puedes escribir la «Respuesta esperada»: solo la ves tú.",
    "«Generar preguntas con IA» (en el examen): escribe el tema y cuántas preguntas quieres de cada tipo. El asistente las propone con su respuesta; desmarca las que no te sirvan y toca «Agregar…». Después las cambias como cualquier pregunta.",
    "«Imprimir / PDF» (en el examen) saca la hoja para aplicarlo en papel: sus preguntas, las opciones y el espacio para responder, sin las respuestas correctas.",
    "En los resultados del examen, abre las respuestas de cada alumno: pon los puntos de las abiertas y, si quieres, un comentario en cada pregunta (en qué falló) y uno general. Con todo revisado, la nota va a la libreta; el alumno y su familia ven tus comentarios.",
    "«Sugerir calificación con IA» (al revisar): el asistente llena los puntos y un comentario de cada respuesta abierta. Revísalos y cámbialos si hace falta; la nota la decides tú y no se guarda hasta «Guardar revisión».",
    "«Chats» (en el menú) tiene el chat de cada una de tus clases: entra y toca «Abrir el chat» para conversar con toda la sección en un solo lugar. Puedes borrar cualquier mensaje y cerrarlo cuando quieras; las familias no lo ven.",
    "«Nueva discusión» (en «Foro de discusión» de la clase): escribe una pregunta abierta para que la clase opine. A tus alumnos les llega un aviso al teléfono. Si le pones fecha límite, se cierra sola ese día; sin fecha, queda abierta hasta que la cierres.",
    "«Responde primero» (al abrir la discusión): cada alumno ve las respuestas de sus compañeros hasta que publica la suya. Así nadie copia y todos piensan su propia respuesta.",
    "En la discusión, tus alumnos responden y se contestan entre ellos con «Responder». Tú también puedes contestarle a cualquiera. Con «📌 Fijar arriba» la dejas primero en la lista; con «🔒 Cerrar», ya nadie responde (y «Reabrir» la abre otra vez). «Borrar» debajo de una respuesta la quita: queda «Respuesta borrada».",
    "«Participación» (a la derecha, o «Ver quién falta» en el teléfono) muestra cuántos participaron y quiénes faltan. Si la discusión vale puntos, toca el nombre de un alumno para ponerle la nota y un comentario: la nota cae en la libreta, como en las tareas.",
    "«Qué debe tener una buena participación» (al abrir o editar la discusión): escribe lo que esperas, por ejemplo «un ejemplo de la vida diaria y contestarle a un compañero». Solo lo ves tú y te ayuda a calificar parejo.",
    "«✨ Sugerir notas con IA» (en «Participación»): la IA lee lo que escribió cada alumno que participó y todavía no tiene nota, y propone la nota y un comentario según lo que pediste. Se abre una ventana para revisarlas: cambia lo que quieras, quita la marca a quien no quieras calificar todavía y toca «Guardar». A la IA no le llegan los nombres de los alumnos.",
  ],
  tip: "Los videos van por enlace de YouTube (súbelos como «no listado»): así no gastan espacio del centro. Una tarea sin valor es solo para entregar. Cuando un alumno ya empezó un examen, sus preguntas no se pueden cambiar.",
};

const MESSAGES: HelpSection = {
  title: "Mensajes con el personal",
  steps: [
    "En «Mensajes», toca «Nuevo mensaje» y elige a la persona (puedes buscarla por nombre). Por ahora es solo entre maestros y dirección.",
    "Escribe y toca «Enviar». Una marca (✓) quiere decir que se envió; dos marcas verdes (✓✓), que ya lo leyó.",
    "Para mandar fotos, videos o documentos, toca el clip (📎) junto al mensaje: «Foto o video» abre la cámara o la galería; «Documento», tus archivos PDF, Word, Excel o PowerPoint. Puedes elegir hasta 5 a la vez y agregar un mensaje antes de «Enviar».",
    "El número junto a «Mensajes» en el menú te dice cuántas conversaciones tienen algo sin leer.",
    "Para que el teléfono te avise, toca «Activar avisos» arriba de tus conversaciones (en la app de Android, el teléfono te pide permiso). En iPhone, primero toca Compartir → «Agregar a inicio» y abre CONECTA desde ese ícono.",
  ],
  tip: "Los avisos llegan de lunes a viernes de 6:00 a. m. a 7:00 p. m. (y también sábado y domingo si el centro tiene jornada de fin de semana); lo que te escriban de noche te lo avisamos al empezar la jornada. Los mensajes y lo que se adjunta no se borran: quedan como registro del centro. Los videos pueden durar hasta un minuto; las fotos se achican solas para gastar menos datos.",
};

const FAMILY_INQUIRIES: HelpSection = {
  title: "Consultas de familias y citas",
  steps: [
    "Las familias escriben a los maestros de sus hijos o a la dirección desde su panel. Te llegan en «Consultas de familias»; el número del menú dice cuántas esperan tu respuesta.",
    "Escribe tu respuesta y toca «Enviar respuesta». Se responde una vez; a la familia le llega un aviso al teléfono.",
    "Si es un pedido de cita, pon el día, la hora y dónde (en el centro, por llamada o videollamada). Si no puedes darla, deja la cita vacía y explícalo en la respuesta.",
    "Si la consulta no te corresponde, «Pasarla a la dirección» con una nota (la familia no ve la nota).",
    "Responde en un máximo de 2 días hábiles: es lo que se le dice a la familia.",
    "La dirección y la coordinación ven todas las consultas del centro y responden las que les escribieron o les pasaron. Nada se borra: queda como registro del centro.",
    "Los avisos al teléfono llegan solo de 6:00 a. m. a 7:00 p. m.; lo que llegue de noche se avisa al empezar la jornada.",
  ],
};

const PANEL_TOOLS: HelpSection = {
  title: "Buscar, configuración y avisos al teléfono",
  steps: [
    "«Buscar…» (arriba, o Ctrl+K en la computadora) te lleva a cualquier pantalla del menú y a cualquier ajuste (por ejemplo, escribe «contraseña» o «bitácora»); el personal también encuentra alumnos por nombre o identidad, y la dirección, al personal.",
    "El menú agrupa las opciones según lo que vas a hacer. En la oficina: «Alumnos», «Asistencia y conducta», «Clases y horario», «Personal» y «Avisos y documentos» («Pagos» va suelto, siempre a la vista); los maestros: «Mis clases», «Mis alumnos» y «Avisos y documentos». Toca el nombre de un grupo para abrirlo o cerrarlo: puedes dejar abiertos los que más usas y el menú los recuerda la próxima vez. El número naranja junto a una opción dice cuántas cosas esperan ahí (consultas, justificaciones, admisiones…); con el grupo cerrado, el número sale junto al nombre del grupo.",
    "«Configuración» (en el menú, arriba de «Ayuda») reúne todos los ajustes en una pantalla: tu contraseña y la verificación en dos pasos, la apariencia y los avisos al teléfono. En la oficina también están los del centro: datos del centro, año lectivo y jornadas, pagos, facturación, exportar datos, bitácora y cierre del año (cada cargo ve los que puede cambiar). Los grados, las materias y los maestros de cada clase están en el menú, en «Clases y horario». «Ver todo en Mi cuenta» abre tu cuenta completa.",
    "En «Configuración» → «Apariencia» eliges «Como el teléfono o la computadora», «Claro» u «Oscuro». El modo oscuro cansa menos la vista de noche.",
    "En «Configuración» → «Avisos al teléfono» activas los avisos y marcas de qué temas quieres enterarte (mensajes, avisos del centro, consultas, justificaciones…) y desde qué hora hasta qué hora. Lo que llegue fuera de ese horario te lo avisamos al empezar el siguiente.",
  ],
};

const EXCUSES_STAFF: HelpSection = {
  title: "Justificaciones de faltas",
  steps: [
    "Las familias justifican una falta desde el teléfono: el motivo y, si tienen, la foto de la constancia. Te llegan en «Justificaciones» (el número del menú dice cuántas esperan) y te avisamos al teléfono.",
    "Al maestro le llegan las de sus secciones; la dirección, la coordinación y la secretaría ven todas.",
    "Toca «Aceptar» y las faltas de esos días pasan solas a «Ausencia justificada», también las que se pasen después. «No aceptar» pide escribir el motivo, que la familia ve.",
  ],
};

const REPORT_OBSERVATIONS: HelpSection = {
  title: "Observaciones de boleta (con borrador de IA)",
  steps: [
    "En «Observaciones de boleta», elige la sección y el parcial. Hay un cuadro por alumno: escribe sus fortalezas, en qué debe mejorar y cómo puede apoyar la familia.",
    "«Redactar las que faltan» pide al asistente un borrador para cada alumno que todavía no tiene observación, con sus notas del parcial, su asistencia y su conducta. Al asistente no van los nombres. Con «Indicaciones» le dices algo para todos (por ejemplo, mencionar la feria de ciencias).",
    "Cada borrador queda marcado «Borrador de IA · revísalo» con los datos que usó. Corrígelo o rehazlo con «Redactar de nuevo»: lo firmas tú.",
    "Nada llega a la boleta hasta que tocas «Guardar observaciones». Lo guardado aparece en la boleta que imprime la oficina y en la que ve la familia. Para quitar una, borra el texto y guarda.",
  ],
  tip: "Escriben el maestro de la sección, la coordinación y la dirección; la secretaría solo las ve. El asistente tiene un límite de pedidos por día.",
};

const REFERRAL_STEPS: HelpSection = {
  title: "Derivar a un alumno a psicología",
  steps: [
    "Si notas que un alumno necesita apoyo (tristeza, cambios bruscos, conflictos), entra a «Derivar a psicología».",
    "Busca al alumno por su nombre (el maestro solo encuentra a los de sus secciones) y tócalo.",
    "En «Qué observaste» cuenta lo que viste y desde cuándo, y toca «Derivar a psicología». Psicología recibe un aviso en el teléfono.",
    "En la misma pantalla ves cómo va: «Por atender», «En atención» o «Cerrada», con una respuesta corta de psicología.",
  ],
  tip: "Lo que psicología escribe en el expediente es confidencial: tú solo ves su respuesta corta. La familia no ve la derivación.",
};

export const HELP_GUIDES: HelpGuide[] = [
  {
    key: "docente",
    title: "Docentes",
    intro:
      "Tu cuaderno en el teléfono: pasas asistencia y registras las notas de cada actividad, aun sin internet. La nota del parcial se calcula sola y queda lista para el SACE.",
    roles: ["docente", "admin", "coordinador"],
    sections: [
      FIRST_LOGIN,
      {
        title: "Tu inicio: lo que te toca ahora",
        steps: [
          "Arriba, la tarjeta te dice qué clase tienes «Ahora» (y cuánto le falta), cuál sigue o cuál quedó sin asistencia, con el botón para pasarla, ir a las notas o al aula.",
          "Dentro de la misma tarjeta, «Cómo vas» muestra en anillos la asistencia de hoy, lo que falta por calificar, tu planificación de la semana y el cierre del parcial (en modo oscuro salen como cuadros de color). Verde: al día; ámbar: pendiente; rojo: urgente. Toca uno para ir directo. Debajo, los cuadros de «Mensajes» y «Publicar aviso», y «Por calificar» con cada tarea o examen que espera tu nota.",
          "«Tus clases de hoy» es tu día en orden, según el horario del centro: la clase de ahora sale resaltada y cada una dice si ya tiene asistencia.",
        ],
        tip: "Las horas salen del horario que arma la secretaría o la dirección. Si una clase no tiene hora, aparece igual en la lista.",
      },
      {
        title: "Usar el cuaderno sin internet",
        steps: [
          "Entra a «Asistencia y notas» una vez con internet. Cuando diga «Listo para usar sin internet en este dispositivo», ya puedes trabajar sin señal.",
          "Sin internet verás «Sin conexión». Todo lo que registres se guarda en el teléfono.",
          "Cuando vuelve la señal se envía solo y aparece «Todo guardado».",
        ],
        tip: "Si el teléfono es compartido, cierra sesión al terminar: se borran tus clases guardadas del dispositivo.",
      },
      {
        title: "Pasar asistencia",
        steps: [
          "En «Asistencia y notas», toca «Tomar asistencia de hoy» en tu sección.",
          "Verás las caras de tus alumnos. Toca «Todos presentes» (abajo) y luego toca la foto de quien faltó: un toque, ausente; dos, llegó tarde; tres, presente otra vez.",
          "Para justificar una ausencia o marcar uno por uno con letras (P, A, T, J), cambia a «Lista» arriba a la derecha. El teléfono recuerda la vista que prefieres.",
          "Al terminar toca «Listo ✓»: verás el resumen del día y tu racha (los días de clase seguidos con la asistencia al día en esa sección).",
          "Para corregir otro día, usa la flecha o elige la fecha y toca «Ver».",
        ],
        tip: "Cada toque se guarda en el teléfono y se envía solo; «Listo ✓» no es obligatorio para guardar.",
      },
      {
        title: "Registrar notas",
        steps: [
          "En «Asistencia y notas», toca «Notas →» en la clase.",
          "«Nueva actividad»: escribe el nombre (por ejemplo, «Tarea 1»), la fecha y cuánto «Vale (puntos)». Cada parcial reparte 100 puntos.",
          "Escribe los puntos de cada alumno. Enter o la flecha ↓ pasan al siguiente alumno y ↑ al anterior, sin soltar el teclado.",
          "Cada nota toma color: verde, 80 % o más de lo que vale la actividad; ámbar, aprobada; rojo, por debajo de la nota mínima. La columna «Nota» muestra cómo va cada alumno en base 100 («≈» mientras no se reparten los 100 puntos).",
          "Arriba ves el promedio del grupo, los puntos repartidos, las notas sin poner, quiénes van reprobando y una gráfica de cuántos alumnos hay en cada rango de nota.",
          "Cuando la clase reparte los 100 puntos y todos tienen nota, la nota del parcial queda lista.",
        ],
        tip: "«Van reprobando» y la etiqueta «En riesgo» te avisan a tiempo qué alumnos necesitan apoyo, antes del cierre del parcial.",
      },
      {
        title: "Planificación semanal",
        steps: [
          "En «Planificación», elige la clase y la semana. Llena la plantilla del centro.",
          "«Imprimir / PDF» (en cada planificación) saca la hoja con el membrete del centro, lista para imprimir o guardar en PDF.",
          "Guarda las veces que quieras. Cuando esté lista, toca «Enviar a revisión» antes del plazo de la semana.",
          "Si te la devuelven, verás las observaciones: corrígela y vuelve a enviarla.",
          "Puedes copiar la planificación de una semana anterior para no empezar de cero.",
          "En jornada de fin de semana planificas por encuentro: cada día de clase es una sesión larga, con lo que harán en casa hasta el próximo. Las tareas nuevas proponen como entrega el próximo encuentro.",
          "Si la materia se imparte en inglés (colegios bilingües), el asistente escribe el borrador en inglés.",
        ],
      },
      {
        title: "Matricular a tus alumnos",
        steps: [
          "Solo si la dirección activó la «Matrícula por los maestros»: en el menú aparece «Matrícula».",
          "Ahí ves a los alumnos de las secciones donde das clase y a los que todavía no tienen matrícula este año.",
          "«Nuevo alumno» registra al alumno con su responsable principal y lo matricula en una de tus secciones.",
          "Para un alumno del año pasado, búscalo, abre su ficha y usa «Matricular».",
          "Los retiros y los traslados los hace la secretaría.",
        ],
      },
      {
        title: "Entregar las cuentas de tus alumnos y sus familias",
        steps: [
          "Solo si la dirección activó la «Entrega de credenciales por los maestros»: en el menú aparece «Credenciales» (o «Matrícula y credenciales»).",
          "Toda la sección de una vez (por ejemplo, en la reunión de padres): elige tu sección en el filtro y toca «Dar acceso a las familias» o «Dar cuentas a los alumnos». Imprime la hoja y recorta una tira para cada uno.",
          "Uno por uno: abre la ficha del alumno y toca «Dar acceso al portal de familias» junto al encargado, o «Darle su cuenta» en «Cuenta del aula virtual».",
          "Se usan la identidad o el correo que ya están en la ficha. Si falta, aparece en una lista: pídele a la secretaría que complete la ficha y vuelve a tocar el botón (solo crea las que faltan).",
          "Las contraseñas temporales se ven una sola vez: imprime la hoja en ese momento.",
          "Las nuevas contraseñas (si alguien la olvida) y quitar accesos los hace la secretaría. Cada cuenta que entregas queda en la bitácora con tu nombre.",
        ],
      },
      {
        title: "Fin de año: notas finales y recuperación",
        steps: [
          "En las notas de la clase, toca «Notas finales y recuperación».",
          "Verás la nota de cada parcial, el promedio y el resultado. La nota final es el promedio de los parciales.",
          "A quien no alcanzó la nota mínima, escríbele la nota de recuperación y toca «Guardar recuperación». Si alcanza la nota mínima, aprueba la materia.",
        ],
      },
      {
        title: "Horario y avisos",
        steps: [
          "En «Horario» ves tus clases de la semana, en todas tus secciones.",
          "En «Avisos» ves lo que la dirección publica para el personal.",
          "También puedes avisar a las familias de tus secciones: escribe el aviso, elige la sección y toca «Publicar aviso». A las familias les llega al teléfono.",
          "En «Respuesta de las familias» eliges «Enterado», «Autorizo / No autorizo» (una excursión) o «Asistiré / No podré asistir» (una reunión). Debajo del aviso ves cuántas familias respondieron cada cosa; «Ver respuestas» muestra quién falta y sus comentarios.",
          "Después de publicarlo, debajo del aviso puedes agregar hasta 5 fotos o archivos (la circular en PDF, la foto del evento).",
        ],
      },
      FAMILY_INQUIRIES,
      MESSAGES,
      DOCUMENTS,
      LIBRARY,
      CLASSROOM,
      EXCUSES_STAFF,
      REPORT_OBSERVATIONS,
      PANEL_TOOLS,
      {
        title: "Reportar un incidente de conducta",
        steps: [
          "En «Conducta», toca «Reportar un incidente».",
          "Busca al alumno por su nombre (solo aparecen los de tus secciones), elige la fecha, la gravedad y el tipo de falta, y describe qué pasó.",
          "La dirección o la coordinación deciden la medida. En «Conducta» ves tus reportes y lo que se decidió.",
          "Si te equivocaste, puedes «Borrar reporte» mientras no tenga una medida.",
          "En cada medida de tus reportes, «Imprimir acta» saca la hoja para que el alumno y su familia la firmen.",
          "Si un alumno está suspendido, en la lista de asistencia aparece «Suspendido hasta el…» y «Todos presentes» no lo marca.",
        ],
        tip: "La familia ve el tipo de falta y la medida, no tu descripción: puede nombrar a otros alumnos.",
      },
      REFERRAL_STEPS,
      {
        title: "Cuando cubres a un compañero",
        steps: [
          "Si la dirección te asigna como sustituto, la clase aparece en «Asistencia y notas» mientras dura la licencia.",
          "Pasas asistencia y registras notas igual que en tus clases. Al terminar la licencia, la clase vuelve sola a su titular.",
        ],
      },
    ],
  },
  {
    key: "direccion",
    title: "Dirección del centro",
    intro:
      "Organizas el centro, das acceso al personal y a las familias, y ves cada día la asistencia, las notas, las planificaciones y los alumnos en riesgo.",
    roles: ["admin"],
    sections: [
      FIRST_LOGIN,
      {
        title: "Para empezar: la lista de arranque",
        steps: [
          "Mientras el centro es nuevo, «Inicio» muestra «Para empezar con CONECTA»: el logo y el color, las jornadas (opcional), los grados y secciones, los maestros, sus clases y los alumnos.",
          "Cada paso se marca solo cuando ya está hecho y la barra dice cuánto falta. «Empezar» te lleva al siguiente paso pendiente.",
          "Al completar todo, la lista desaparece. Si no la necesitas, «Ocultar» la quita de tu inicio en ese navegador.",
        ],
      },
      {
        title: "Dar acceso al personal",
        steps: [
          "En «Personal y usuarios», usa «Cargar personal desde Excel»: una fila por persona con nombre, identidad, correo (si tiene) y cargo.",
          "«Revisar archivo» muestra los errores de cada fila. Corrige el Excel hasta que no haya errores y confirma.",
          "Imprime la hoja de accesos: cada persona recibe su usuario y su contraseña temporal. No se vuelven a mostrar.",
          "Para una sola persona, usa el formulario «Nuevo usuario»: escribe sus nombres y apellidos; la identidad y el correo son opcionales.",
          "El usuario se crea solo: la inicial del nombre y el primer apellido (Lucía Paz Mejía → lpaz). Si ya existe, se agrega el segundo apellido (lpazm). Lo ves en la lista del personal.",
          "Para corregir un nombre o una identidad mal escrita, usa «Corregir datos». Para cambiar el cargo, «Cambiar cargo».",
          "Para la enfermera y la psicóloga u orientadora, elige el cargo «Enfermería» o «Psicología y orientación»: entran directo a su pantalla.",
          "La secretaría también puede crear cuentas, pero solo de maestros. Cambiar contraseñas, cargos o desactivar a alguien sigue siendo de la dirección.",
        ],
      },
      {
        title: "Enfermería y psicología del centro",
        steps: [
          "En «Enfermería» ves las fichas de salud y las visitas de la semana. Si el centro no tiene enfermera, la secretaría o la dirección anotan los primeros auxilios ahí mismo.",
          "En «Psicología» ves las derivaciones abiertas y cuántas atenciones tuvo cada alumno, y cuándo es su próximo seguimiento.",
          "Lo que escribe psicología es confidencial: ni la dirección lee las notas. Cada vez que alguien abre un expediente queda en la «Bitácora».",
          "Para pedir que psicología atienda a un alumno, «Derivar a un alumno».",
        ],
      },
      {
        title: "Logo y color del colegio",
        steps: [
          "En «Configuración» → «Datos del centro» sube el logo del colegio (PNG, JPG o WebP de hasta 300 KB): sale en el panel y en los documentos en PDF.",
          "En «Color del colegio» toca el color que más se parezca al del escudo o el uniforme: la página se pinta con él para verlo antes. Toca «Guardar color».",
          "Desde ese momento, los botones, el menú y la pantalla de entrada se ven con ese color para todo el personal, las familias y los alumnos.",
        ],
      },
      {
        title: "Configurar pagos: cuentas del banco y tarjeta (Tilopay)",
        steps: [
          "En «Configuración» → «Configurar pagos» (también desde «Pagos»), escribe las cuentas del centro para depósitos y transferencias (banco, número de cuenta y a nombre de quién). Las familias las ven cuando avisan que ya pagaron.",
          "Para la tarjeta, en la misma página escribe el API Key, el API User y el API Password de la cuenta Tilopay del centro (admin.tilopay.com → Integraciones de plataforma). El dinero llega directo al centro.",
          "Mientras la cuenta de Tilopay esté en modo de prueba, elige «En modo de prueba»: se paga con tarjetas de prueba y el recibo dice «PAGO DE PRUEBA». Cuando Tilopay active los cobros reales, cambia a «En producción».",
          "Solo la dirección anula un pago mal registrado (los cobros vuelven a quedar pendientes). Si fue con tarjeta, la devolución del dinero se hace en Tilopay.",
        ],
      },
      {
        title: "Recordatorios de pago",
        steps: [
          "Vienen encendidos: CONECTA le avisa al teléfono a la familia 3 días antes de que venza un pago y, si no paga, al día siguiente de vencer y luego cada semana (hasta tres veces). Los avisos salen entre 9 de la mañana y 7 de la noche.",
          "Para cambiar los días o apagarlos, en «Configuración» → «Configurar pagos» → «Recordatorios de pago».",
          "El aviso no dice montos ni nombres: la familia abre CONECTA y ve su estado de cuenta. Solo lo reciben las familias con cuenta en CONECTA y con los avisos activados.",
          "Las deudas de más de 30 días cuando se encienden no reciben recordatorio automático: para esas, la secretaría usa «Recordar».",
        ],
      },
      {
        title: "Facturas con CAI (SAR)",
        steps: [
          "Primero el centro pide a la SAR, en su Oficina Virtual, la autorización para emitir facturas con su propio sistema (autoimpresor). La SAR entrega el CAI, el rango de números autorizado y la fecha límite de emisión.",
          "En «Configuración» → «Facturación con CAI» (también desde «Pagos» → «Facturación (CAI)»), escribe los datos del centro tal como están en el RTN (razón social, RTN, dirección y teléfono), marca «Emitir facturas con CAI» y toca «Guardar datos del emisor».",
          "Toca «Registrar un CAI» y escribe el CAI, el establecimiento, el punto de emisión, el primer y el último número del rango y la fecha límite; luego «Registrar rango». Si ya emitiste facturas de ese rango en otro sistema, pon en «Siguiente número a usar» el que sigue.",
          "Con «Emitir la factura sola al confirmar cada pago», cada pago confirmado (en caja, por depósito o con tarjeta) sale con su factura. Si la apagas, la oficina la emite desde el recibo con «Emitir factura».",
          "En cada cobro eliges el ISV: la matrícula y la colegiatura van exentas; útiles, uniformes o transporte pueden ir gravados al 15 % o al 18 % (el monto ya incluye el impuesto). Confírmalo con el contador del centro.",
          "Cuando falten pocos números o se acerque la fecha límite, «Pagos» muestra un aviso: pide a tiempo el siguiente CAI y regístralo. Si se acaba, los pagos se siguen registrando, pero salen sin factura hasta registrar el nuevo.",
          "Solo la dirección anula una factura («Anular factura», con el motivo). El número queda usado y anulado, como pide la SAR. Si se anula el pago, su factura se anula sola.",
          "«Facturas del mes» es el libro de ventas: exento, gravado, ISV y total de cada factura. «Descargar para Excel» es para el contador y la declaración del ISV.",
        ],
        tip: "CONECTA todavía no emite notas de crédito ni notas de débito: si hace falta una, hazla en el sistema del contador.",
      },
      {
        title: "Admisiones en línea (familias nuevas)",
        steps: [
          "En «Admisiones» → «Página pública», marca «Recibir solicitudes en la página pública», elige el año escolar y los grados con cupo, escribe una bienvenida y los requisitos, y toca «Guardar».",
          "Toca «Copiar enlace» y compártelo por WhatsApp, Facebook o en la web del centro. La familia llena la solicitud desde el teléfono, sin crear cuenta, y sube fotos o PDF de la partida, la boleta y la identidad.",
          "Al enviar, la familia recibe un código de 8 letras y números. Con ese código y la fecha de nacimiento del alumno ve cómo va su solicitud y puede subir documentos que falten.",
          "Cada solicitud nueva sale en «Admisiones» (el número del menú dice cuántas nadie ha abierto). Ábrela, revisa los datos y los documentos («Ver»), y llama o escribe por WhatsApp a la familia desde ahí.",
          "En «Respuesta» elige el estado (en revisión, aceptada, en lista de espera o no admitida) y escribe el «Mensaje para la familia»: qué traer, cuándo venir a la entrevista. Las «Notas internas» solo las ve el personal.",
          "Cuando la aceptes, toca «Matricular» y elige la sección: se crean el alumno y su responsable (si ya es familia de otro alumno, se reutiliza) y queda matriculado. La familia ve «Matrícula completa».",
        ],
        tip: "Para cerrar las admisiones, quita la marca de «Recibir solicitudes» y guarda: la página dice que el centro no está recibiendo solicitudes.",
      },
      {
        title: "Lo que lleva la secretaría",
        steps: [
          "La secretaría crea grados, secciones y materias, asigna qué maestro da cada clase, arma el horario, registra licencias y sustitutos y crea las cuentas de los maestros nuevos. No necesita pedírtelo.",
          "Cada cambio queda en la «Bitácora» con su nombre, la fecha y la hora.",
          "Siguen solo contigo: el año lectivo, los parciales y la nota mínima, las jornadas, los datos del centro, la configuración de pagos y de facturación, los cargos del personal y el cierre del año.",
          "Si quedó alguna solicitud de la secretaría de antes de este cambio, «Solicitudes» aparece en el menú hasta que la confirmes o la rechaces.",
        ],
      },
      {
        title: "Matrícula por los maestros",
        steps: [
          "En «Alumnos y familias», «Matrícula por los maestros» → «Activar».",
          "Cada maestro registra y matricula a los alumnos de las secciones donde ya tiene clases asignadas. Así, en tiempo de matrícula, la dirección y la secretaría quedan más libres.",
          "Los retiros, los traslados, la importación desde Excel y los accesos siguen en la secretaría.",
          "Cuando termine la matrícula, «Desactivar».",
        ],
      },
      {
        title: "Entrega de credenciales por los maestros",
        steps: [
          "En «Alumnos y familias», «Entrega de credenciales por los maestros» → «Activar». Es aparte de la matrícula: puedes activar una, la otra o las dos.",
          "Cada maestro crea las cuentas que faltan del portal de familias y del aula virtual, solo de los alumnos matriculados en las secciones donde da clase, e imprime la hoja para entregarlas (por ejemplo, en la reunión de padres).",
          "El maestro no escribe la identidad ni el correo: se usan los de la ficha. Completar fichas, dar nuevas contraseñas y quitar accesos siguen en la secretaría.",
          "Cada cuenta entregada queda en la «Bitácora» con el nombre del maestro.",
          "Cuando terminen de entregarlas, «Desactivar».",
        ],
      },
      {
        title: "Organizar el año",
        steps: [
          "En «Configuración» → «Año lectivo y jornadas»: crea el año lectivo, ajusta las fechas de los parciales y la nota mínima.",
          "En el menú, «Clases y horario» → «Grados, materias y maestros». Pestaña «1. Grados y secciones»: cada grado es una tarjeta; toca «+ Agregar grado» y, en cada grado, «+ Sección» (la letra ya viene sugerida).",
          "Pestaña «2. Materias»: agrega cada materia en una línea. En los colegios bilingües, marca si «se imparte en» español o inglés: el asistente de planificación escribe en ese idioma.",
          "Pestaña «3. Maestros por clase»: elige la sección y ponle maestro a cada materia con el selector; se guarda al momento. Lo que sale en amarillo «Sin maestro» se da en otras secciones del grado y aquí falta. En primaria, «Un mismo maestro para todas» asigna la sección completa de una vez.",
          "Si un docente se va, cámbialo en el selector de la clase: la clase pasa a la persona nueva con sus notas y planificaciones.",
          "Todo se puede corregir con «Editar». Lo que ya tiene alumnos o notas no se puede eliminar: el sistema te dice qué hacer.",
        ],
      },
      {
        title: "Jornadas: matutina, nocturna, fin de semana",
        steps: [
          "Si el centro tiene más de una jornada, en «Configuración» → «Año lectivo y jornadas» agrega cada una con sus días de clase (por ejemplo, «Fin de semana»: sábado y domingo; «Dominical»: solo domingo).",
          "Al crear o editar una sección, elige su jornada. Las secciones sin jornada siguen de lunes a viernes.",
          "Cada jornada puede tener su propio color y su logo: en «Configuración» → «Año lectivo y jornadas», el apartado «Logo y color de cada jornada». Así las boletas y constancias de sus alumnos salen con la identidad de su jornada (por ejemplo, la de lunes a viernes y la de domingo, con el mismo colegio).",
          "En «Horario», cada jornada tiene sus propias horas de clase (la nocturna no empieza a las 7). Un docente que da clases en dos jornadas no puede quedar a la misma hora el mismo día.",
          "Con eso se ajustan solos la planificación (un texto por cada día de clase; en fin de semana, por encuentro), la asistencia, el calendario y la alerta de inasistencia, que en fin de semana salta desde la primera falta.",
          "Si alguna jornada tiene clases sábado o domingo, los avisos en el celular también llegan esos días.",
        ],
        tip: "En «Alumnos y familias» puedes filtrar por jornada.",
      },
      {
        title: "Licencias y sustitutos",
        steps: [
          "En «Licencias y sustitutos», «Registrar licencia» con el docente, el motivo y las fechas. Regístrala a más tardar el día que empieza.",
          "En «Clases sin maestro hoy», asigna quién cubre cada clase o usa «Cubrir todas».",
        ],
        tip: "La departamental ve en su tablero, el mismo día, las clases que quedan sin maestro.",
      },
      {
        title: "Seguimiento diario",
        steps: [
          "En «Inicio», la tarjeta de arriba resume lo que pide atención hoy y trae tus accesos directos. «Pulso del centro» te da el día de un vistazo en cuadros de color: la asistencia de hoy, el cobro del mes (lo que vence este mes y cuánto ya se pagó), las clases con las notas del parcial completas y cuántos alumnos necesitan apoyo. Rojo pide atención, naranja cuidado y verde va bien. Toca cualquiera para ver el detalle.",
          "Debajo, «Asistencia de la semana por sección» pinta cada sección por día en verde (95 % o más), ámbar (85 a 94 %) o rojo (menos de 85 %): así ves qué grado falta más y qué día. «Avance de notas por maestro» muestra las clases completas de cada docente; «Escribirle» abre un mensaje con él y «Recordar a los atrasados» les manda a todos los que deben notas un mensaje con sus clases pendientes y los días que faltan para el cierre.",
          "«Hoy en el centro» junta lo demás del día (cobros vencidos, planificaciones y, si hay, maestros con licencia). Debajo, «Espera tu respuesta» junta lo que te toca a ti (planificaciones por revisar, consultas de familias, justificaciones, admisiones, traslados), cada uno con su botón para ir directo.",
          "Mientras el centro se pone en marcha, «Para empezar con CONECTA» queda arriba en una sola línea con su avance: tócala para ver los pasos.",
          "En «Seguimiento del centro» ves el avance de notas de cada clase, la asistencia y los alumnos en riesgo por faltas o por notas bajas.",
          "Cuando faltan 7 días o menos para el cierre de notas, aparece un aviso con las clases atrasadas.",
          "Al cierre del parcial, descarga el «Cuadro de calificaciones para el SACE» de cada sección: un Excel con la identidad y la nota de cada alumno por materia.",
          "En «Planificación» revisas las planificaciones de la semana: «Aprobar» o «Devolver con observaciones».",
        ],
      },
      {
        title: "Alumnos en riesgo: seguimiento",
        steps: [
          "En «Seguimiento del centro», cada alumno en riesgo dice si ya tiene seguimiento.",
          "«Registrar seguimiento»: anota qué se hizo (llamada, reunión, visita, referido a orientación…) y qué se acordó.",
          "«Avisar a la familia» y «Pedir cita» (junto a cada alumno, también en «Inicio», en «Necesitan atención») abren un aviso solo para su familia, ya escrito para que lo ajustes.",
          "Todo queda en la ficha del alumno, con la fecha y quién lo registró.",
        ],
      },
      {
        title: "Horario de clases",
        steps: [
          "En «Horario», escribe las horas de clase del centro (los recreos no se escriben).",
          "Elige una sección y, en cada día y hora, la clase que va. El sistema no deja poner a un docente en dos secciones a la misma hora.",
          "Los docentes ven su horario y las familias el de la sección de su hijo.",
        ],
      },
      {
        title: "Avisos",
        steps: [
          "En «Avisos», publica reuniones, entrega de boletas o suspensiones de clase.",
          "Elige si es para el personal, para las familias o para ambos, y si es solo para una sección. Vence solo (30 días si no dices otra fecha).",
          "Las familias lo ven en «Mis hijos» y les llega un aviso al teléfono.",
          "En «Respuesta de las familias» eliges «Enterado» (que confirmen que lo leyeron), «Autorizo / No autorizo» (una excursión, una actividad) o «Asistiré / No podré asistir» (una reunión). Debajo del aviso ves cuántas respondieron cada cosa; «Ver respuestas» muestra quién falta y los comentarios de quienes dijeron que no.",
          "Para escribirle solo a la familia de un alumno, en «Seguimiento del centro» o en «Inicio» toca «Avisar a la familia» o «Pedir cita» junto a su nombre: el aviso sale para esa familia y, en la cita, responde si puede asistir o propone otra fecha.",
          "Debajo de cada aviso que publicaste puedes agregar hasta 5 fotos o archivos (PDF, Word, Excel o PowerPoint).",
        ],
      },
      FAMILY_INQUIRIES,
      MESSAGES,
      DOCUMENTS,
      LIBRARY,
      CLASSROOM,
      CALENDAR,
      EXCUSES_STAFF,
      REPORT_OBSERVATIONS,
      PANEL_TOOLS,
      {
        title: "Traslados entre centros",
        steps: [
          "Para un alumno que se va: en su ficha, «Trasladar a otro centro» y elige el centro de destino. Se retira su matrícula aquí.",
          "Si un alumno dejó de asistir sin trámite, no es un traslado: en su ficha, «Registrar retiro», elige el tipo «Deserción». Después lo encuentras en el filtro «Desertores» de Alumnos.",
          "Si el nuevo centro no usa CONECTA, elige «Otro centro (no usa CONECTA)», escribe su nombre e imprime la «Constancia de traslado» con sus notas y asistencia del año para que la familia la lleve.",
          "Si el centro usa CONECTA, lo ve en «Traslados» (con un número en el menú) con sus datos, sus responsables y sus notas del año, y lo «Recibe» en una sección.",
          "Para un alumno que llega: en «Traslados», elige la sección y toca «Recibir». Después dale acceso a la familia: su usuario era del centro anterior.",
          "Si llegó por error o no hay cupo, toca «No recibirlo» y escribe el motivo: el otro centro lo ve y el alumno vuelve a su sección allá.",
          "Si te equivocaste al trasladar, toca «Anular»: el alumno vuelve solo a su sección.",
          "Si un alumno llega de un centro que no usa CONECTA, regístralo como nuevo y anota de dónde viene en «¿Viene de otro centro?».",
        ],
      },
      {
        title: "Constancias y bitácora",
        steps: [
          "En la ficha del alumno, «Constancia de matrícula» abre la constancia lista para imprimir, firmar y sellar.",
          "Para el alumno que se gradúa, «Finiquito de graduación» (en la ficha) imprime el paz y salvo: que canceló todo y queda apto para graduarse. Solo sale si no tiene cargos pendientes en ningún año; si los tiene, muestra cuánto debe.",
          "«Bitácora» (en «Configuración») muestra quién hizo qué y cuándo en el centro. Nadie la puede modificar.",
          "Si el equipo de CONECTA les ayuda a configurar el centro, lo que hace aparece como «Soporte CONECTA» con el nombre de la persona, desde que entra (con el motivo) hasta que sale.",
        ],
      },
      {
        title: "Cierre del año y paso de grado",
        steps: [
          "Crea en «Configuración» → «Año lectivo y jornadas» el año lectivo siguiente. En «Configuración» → «Cierre del año» puedes crear de una vez las mismas secciones.",
          "«Cierre del año» muestra cada sección: quiénes pasan de grado y quiénes repiten, según las notas finales y las recuperaciones.",
          "Decide los casos pendientes alumno por alumno, toca «Revisar» y luego «Matricular» en el año siguiente.",
          "Al final, marca el año nuevo como vigente en «Configuración» → «Año lectivo y jornadas».",
        ],
      },
      {
        title: "Conducta: incidentes y medidas",
        steps: [
          "En «Conducta» ves los incidentes del año. «Esperan decisión» filtra los que todavía no tienen medida.",
          "En cada incidente, «Decidir una medida»: llamado de atención, citación a la familia, compromiso de conducta, suspensión o expulsión. Escribe la nota para la familia: la ve en su portal.",
          "En el llamado de atención eliges si se avisa a la familia («Avisar a la familia»); si no, queda solo en el registro del centro. Lo demás siempre se le avisa.",
          "«Imprimir acta» saca la hoja de cada medida, con la identidad del alumno, su encargado y las líneas para firmar.",
          "La suspensión pide su primer y último día (máximo 30 días). La suspensión y la expulsión las decide solo la dirección.",
          "La expulsión retira la matrícula del alumno con esa fecha. Hay que confirmarla antes de registrarla.",
          "Mientras dura una suspensión, el alumno aparece «Suspendido hasta el…» en la lista de asistencia del maestro.",
          "Las medidas no se borran: si fue un error, «Anular» la deja en el historial como anulada. Anular una expulsión no vuelve a matricular: eso se hace desde la ficha del alumno.",
        ],
        tip: "Aplica las medidas según el reglamento interno del centro. La departamental ve cuántas suspensiones y expulsiones hay.",
      },
      {
        title: "Datos del centro",
        steps: [
          "«Exportar datos» (en «Configuración») descarga en Excel la matrícula, las notas de cada parcial y la asistencia del año.",
          "Son datos de menores: guárdalos con cuidado. Cada descarga queda registrada.",
        ],
      },
    ],
  },
  {
    key: "coordinacion",
    title: "Coordinación académica",
    intro:
      "Acompañas a los docentes: revisas sus planificaciones, el avance de las notas y a los alumnos en riesgo.",
    roles: ["coordinador"],
    sections: [
      FIRST_LOGIN,
      DOCUMENTS,
      LIBRARY,
      CLASSROOM,
      {
        title: "Revisar planificaciones",
        steps: [
          "En «Planificación» verás el tablero del centro con las planificaciones de la semana.",
          "Abre cada una y toca «Aprobar», o «Devolver con observaciones» claras para que el docente la corrija.",
        ],
      },
      {
        title: "Notas y alumnos en riesgo",
        steps: [
          "En «Inicio», «Pulso del centro» muestra la asistencia de hoy, el avance de notas del parcial, la asistencia de la semana por sección (en colores) y el avance de notas de cada maestro.",
          "En «Seguimiento del centro» revisa qué clases van atrasadas con las notas y qué alumnos están en riesgo.",
          "Habla con el docente a tiempo: la alerta aparece antes del cierre del parcial, cuando todavía se puede ayudar al alumno.",
        ],
      },
      {
        title: "Conducta",
        steps: [
          "En «Conducta» revisa los incidentes que reportan los docentes; «Esperan decisión» muestra los pendientes.",
          "Registra el llamado de atención, la citación a la familia o el compromiso de conducta, con una nota para la familia. En el llamado eliges si se le avisa.",
          "«Imprimir acta» saca la hoja de cada medida para firmarla.",
          "La suspensión y la expulsión las decide la dirección.",
        ],
      },
      FAMILY_INQUIRIES,
      EXCUSES_STAFF,
      REPORT_OBSERVATIONS,
      PANEL_TOOLS,
    ],
  },
  {
    key: "secretaria",
    title: "Secretaría",
    intro:
      "Llevas la matrícula, los datos de los alumnos y sus responsables, los cobros, los grados y las clases de los maestros, y das acceso a las familias.",
    roles: ["secretaria", "admin"],
    sections: [
      FIRST_LOGIN,
      {
        title: "Tu inicio: «Para resolver hoy»",
        steps: [
          "Al entrar, «Inicio» te muestra en una lista lo que hay que resolver hoy, siempre en el mismo orden: admisiones nuevas, justificaciones de faltas, traslados por recibir, maestros ausentes (clases sin maestro), cobros vencidos y la asistencia del día.",
          "Lo que tiene pendientes sale con un número en amarillo o rojo y su botón («Revisar», «Recibir», «Asignar sustituto»…): tócalo y vas directo a resolverlo. Lo que está al día sale en verde.",
          "Arriba tienes los accesos rápidos: «Nuevo alumno», «Registrar pago», «Publicar aviso», «Mensajes» y «Documentos».",
        ],
      },
      DOCUMENTS,
      CALENDAR,
      {
        title: "Matrícula",
        steps: [
          "Para muchos alumnos a la vez: en «Alumnos y familias», «Importar alumnos desde Excel». Revisa la vista previa y confirma.",
          "Para un alumno: «Nuevo alumno», con su responsable principal y la sección.",
          "Si el alumno es mayor de edad o paga él su colegiatura (común en jornada de fin de semana), marca «El alumno responde por sí mismo»: no necesita responsable y, con su cuenta del aula virtual, ve sus cobros y paga. Al poner una fecha de nacimiento de 18 años o más se marca solo.",
          "En la ficha del alumno puedes «Cambiar de sección», «Registrar retiro» o volver a «Matricular».",
        ],
      },
      {
        title: "Fotos de los alumnos",
        steps: [
          "Una foto: en la ficha del alumno, toca la cámara junto a su nombre. En el teléfono puedes tomarla en ese momento o elegirla de la galería. «Quitar foto» la borra.",
          "Muchas a la vez: en «Alumnos y familias», «Subir fotos». Cada archivo debe llamarse con la identidad del alumno (0801201105555.jpg, con o sin guiones). Antes de subir ves a quién corresponde cada foto y cuáles no se encontraron.",
          "Si el alumno ya tiene foto, puedes elegir si se cambia o se deja la que tiene.",
          "Cuando la familia manda la foto en la solicitud de admisión, queda como foto del alumno al matricularlo.",
        ],
        tip: "La foto se guarda cuadrada y liviana. La ven solo el personal del centro (en la lista, la ficha y la asistencia), la familia del alumno y el propio alumno con su cuenta: nunca hay un enlace público.",
      },
      {
        title: "Cobros y pagos",
        steps: [
          "En «Pagos», «Nuevo cobro»: concepto, monto, vencimiento y a quiénes (todo el centro, un grado o una sección). Se crea un cobro para cada alumno.",
          "«Quién debe» muestra el saldo de cada alumno por sección. Toca un alumno para ver su estado de cuenta.",
          "«Recordar» junto a un alumno le manda a su familia un aviso al teléfono de que tiene un pago pendiente (una vez al día). «Recordar a quienes tienen saldo vencido» lo manda a todas de una vez. «Sin cuenta» quiere decir que nadie de su familia tiene cuenta en CONECTA: dale acceso desde su ficha.",
          "Para registrar un pago, busca al alumno en «Quién debe» (hay buscador), marca los cobros y elige efectivo, depósito o transferencia. En depósito y transferencia escribe el banco, el número de referencia y la fecha, y si quieres sube la foto de la boleta. Toca «Registrar pago y ver recibo»: el recibo se numera solo y se puede imprimir.",
          "CONECTA no deja registrar dos veces el mismo número de referencia del mismo banco: así no se cuenta dos veces el mismo depósito.",
          "Cuando una familia avisa desde su cuenta que ya depositó o transfirió, aparece en «Pagos por confirmar» con el banco, la referencia, la fecha y la foto del comprobante. Búscalo en el estado de cuenta del banco: si está, toca «Confirmar» (se genera el recibo); si no, «Rechazar» y escribe por qué (la familia lo ve).",
          "«Reporte de lo recibido» muestra lo que entró entre dos fechas, con totales por forma de pago y por banco. «Descargar para Excel» sirve para cuadrar con la caja y con el estado de cuenta del banco.",
          "Los pagos con tarjeta de las familias llegan solos, con su recibo.",
        ],
      },
      {
        title: "Facturas",
        steps: [
          "Si la dirección activó la facturación con CAI, cada pago confirmado sale con su factura: la ves en el recibo y en el estado de cuenta del alumno («Factura 000-001-01-…»).",
          "Si la familia pide la factura a nombre de una empresa o con su RTN, en el estado de cuenta del alumno, «Datos para la factura» → «Cambiar». Desde ahí todas sus facturas salen a ese nombre; en blanco salen a «Consumidor final».",
          "Para una sola factura con otro nombre (o con orden de compra exenta, constancia de exonerado o registro de la SAG), en el recibo toca «Otro nombre o RTN» y luego «Emitir factura» (solo cuando el pago todavía no tiene factura). Si ya salió a «Consumidor final» y la piden con RTN, la dirección la anula y desde el mismo recibo se emite la nueva.",
          "«Imprimir o guardar PDF» saca el original (cliente) y la copia (centro).",
          "«Facturas del mes» muestra el libro de ventas para el contador, con «Descargar para Excel».",
        ],
        tip: "Si en «Pagos» aparece un aviso de facturación (por ejemplo, que se acaba el rango), avísale a la dirección.",
      },
      {
        title: "Admisiones en línea",
        steps: [
          "Las familias nuevas llenan la solicitud en la página pública del centro (el enlace está en «Admisiones» → «Página pública», con «Copiar enlace»).",
          "En «Admisiones» ves las solicitudes por decidir. Ábrela para ver los datos del alumno y del responsable y los documentos que subió la familia.",
          "Llama o toca «Escribir por WhatsApp» para coordinar la entrevista. En «Respuesta» cambia el estado y deja el mensaje que la familia verá al consultar con su código.",
          "Cuando esté aceptada, «Matricular» con la sección: el alumno y su responsable quedan en «Alumnos y familias». Después puedes crearle la cuenta a la familia desde la ficha del alumno.",
        ],
        tip: "Si la familia perdió el código, búscala en «Admisiones»: el código está debajo del nombre del alumno.",
      },
      {
        title: "Grados, materias y clases de los maestros",
        steps: [
          "En el menú, «Clases y horario» → «Grados, materias y maestros», sigue las pestañas en orden. «1. Grados y secciones»: cada grado es una tarjeta con su botón «+ Sección». «2. Materias»: agrega cada materia en una línea. Todo se puede corregir con «Editar».",
          "«3. Maestros por clase»: elige la sección y, en cada materia, el maestro. Se guarda al momento y la clase le aparece al maestro para su asistencia, sus notas y su planificación.",
          "Lo que sale en amarillo «Sin maestro» son materias que se dan en otras secciones del mismo grado y aquí falta asignar. Arriba de la pantalla ves cuántas clases faltan.",
          "«Agregar materias a esta sección» marca varias materias a la vez con su maestro; «Un mismo maestro para todas» sirve para el maestro de grado de primaria.",
          "Si un maestro se va o cambia de clase, cámbialo en el selector de la clase: pasa a la persona nueva con sus notas y planificaciones.",
          "El año lectivo, los parciales, la nota mínima y las jornadas los define la dirección.",
        ],
        tip: "Lo que ya tiene alumnos o notas no se puede eliminar: el sistema te dice qué hacer. Todo lo que cambias queda en la bitácora de la dirección.",
      },
      {
        title: "Cuentas de los maestros nuevos",
        steps: [
          "En «Personal y usuarios», llena «Nuevo maestro» con sus nombres y apellidos; la identidad y el correo son opcionales.",
          "Anota el usuario y la contraseña temporal que aparecen y entrégaselos al maestro: la cambia al entrar y no se vuelve a mostrar.",
          "Solo creas cuentas de maestros. Si hace falta otra cuenta, cambiar una contraseña o desactivar a alguien, pídeselo a la dirección.",
        ],
      },
      {
        title: "Horario de clases",
        steps: [
          "En «Horario», escribe las horas de clase del centro (los recreos no se escriben).",
          "Elige una sección y, en cada día y hora, la clase que va. El sistema no deja poner a un maestro en dos secciones a la misma hora.",
        ],
      },
      {
        title: "Licencias y sustitutos",
        steps: [
          "En «Licencias y sustitutos», «Registrar licencia» con el maestro, el motivo y las fechas. Regístrala a más tardar el día que empieza.",
          "En «Clases sin maestro hoy», asigna quién cubre cada clase o usa «Cubrir todas».",
        ],
      },
      {
        title: "Mensajes con los maestros",
        steps: [
          "En «Mensajes», «Nueva conversación» y elige al maestro o a la dirección.",
          "Ves cuándo leyeron lo que escribiste.",
        ],
      },
      {
        title: "Revisar planificaciones",
        steps: [
          "En «Planificación» ves el tablero del centro con las planificaciones de la semana, una sección por desplegable.",
          "Abre una enviada y elige «Aprobar» o «Devolver con observaciones». La secretaría y la dirección revisan; no planifican.",
        ],
      },
      {
        title: "Responsables",
        steps: [
          "En la ficha del alumno, «Agregar responsable» para otro familiar.",
          "«Corregir datos» cambia el nombre, la identidad, el teléfono o el correo. Vale para todos sus hijos en el centro.",
          "«Hacer principal» indica a quién se llama primero.",
        ],
      },
      {
        title: "Acceso de las familias al portal",
        steps: [
          "En la ficha del alumno, junto al responsable, «Acceso al portal de familias».",
          "Toda una sección de una vez (por ejemplo, para la reunión de padres): en «Alumnos y familias», filtra por la sección y toca «Dar acceso a las familias». Se crea al responsable principal de cada alumno (marca la casilla para incluir a los demás encargados); un encargado con varios hijos recibe una sola cuenta. Imprime la hoja y recorta una tira para cada familia.",
          "Los que no tienen identidad ni correo en su ficha aparecen en una lista: complétala y vuelve a tocar el botón (solo crea las que faltan).",
          "Imprime la carta: lleva el usuario (su identidad o correo) y una contraseña temporal. Al entrar, la familia elige la suya.",
          "Si la olvidan, desde el mismo lugar se da una nueva contraseña temporal.",
        ],
      },
      {
        title: "Boleta y constancia",
        steps: [
          "En la ficha del alumno, «Boleta» abre la boleta informativa lista para imprimir. Arriba se elige «Español» o «English».",
          "«Constancia de matrícula» abre la constancia para firmar y sellar.",
          "La boleta incluye las observaciones que guardó el maestro en cada parcial. «Observaciones de la sección» (arriba de la boleta) muestra cuáles faltan.",
        ],
      },
      {
        title: "Cuentas de los alumnos (aula virtual)",
        steps: [
          "Con su cuenta, el alumno ve sus clases, entrega tareas y presenta exámenes. Recomendado desde 7.º grado; en primaria la familia entrega por ellos.",
          "Uno por uno: en la ficha del alumno, «Cuenta del aula virtual» → «Darle su cuenta». Entra con su identidad (o su correo, si no la tiene).",
          "Toda una sección: en «Alumnos y familias», filtra por la sección y toca «Dar cuentas a la sección». Imprime la hoja de accesos y recorta una tira para cada alumno.",
          "Las contraseñas temporales solo se muestran una vez. Si un alumno la olvida, en su ficha: «Nueva contraseña temporal».",
        ],
      },
      {
        title: "Si alguien pide eliminar su cuenta",
        steps: [
          "Cualquier persona puede pedirlo (por un alumno, también su familia). Quítale el acceso ese mismo día:",
          "Alumno: en su ficha, «Cuenta del aula virtual» → «Quitar cuenta». Familia: en la ficha del alumno, junto al responsable, «Quitar acceso». Personal: la dirección, en «Personal y usuarios», «Desactivar».",
          "Después avisa a Jc-System con el nombre y el correo o la identidad con que entraba: el equipo de la plataforma elimina la cuenta en un máximo de 30 días.",
        ],
        tip: "Las notas, la asistencia y la ficha del alumno no se borran: son el registro escolar del centro.",
      },
      {
        title: "Traslados y avisos",
        steps: [
          "Si un alumno se va a otro centro: en su ficha, «Trasladar a otro centro». Si ese centro no usa CONECTA, imprime la constancia de traslado.",
          "Los alumnos que llegan aparecen en «Traslados» (con un número en el menú): elige la sección y «Recibir», o «No recibirlo» con el motivo.",
          "En «Avisos» puedes publicar avisos para las familias o el personal, con hasta 5 fotos o archivos.",
        ],
      },
      EXCUSES_STAFF,
      PANEL_TOOLS,
    ],
  },
  {
    key: "alumnos",
    title: "Alumnos",
    intro:
      "Tu aula virtual: tus notas, tus clases, las tareas y los exámenes, desde el teléfono o la computadora.",
    roles: ["estudiante"],
    sections: [
      {
        title: "Entrar",
        steps: [
          "El centro te entrega una tira con tu usuario (tu número de identidad o tu correo) y una contraseña temporal.",
          "Al entrar por primera vez eliges tu propia contraseña. No se la compartas a nadie.",
          "Si la olvidas, pídele una nueva a la secretaría del centro.",
        ],
      },
      {
        title: "Tu inicio: lo próximo, tus materias y tus logros",
        steps: [
          "Arriba, «Lo próximo» te dice qué entregar primero, con cuántos días, horas y minutos te quedan. El botón (en el color del colegio) te lleva directo a la tarea o al examen. Si no tienes nada pendiente, dice «¡Estás al día!». Al lado, cuatro cuadros de color: tu promedio, la materia que necesita refuerzo (o la mejor), tu logro más reciente y lo que tienes pendiente.",
          "«Hoy» muestra tus clases del día en orden: las que ya pasaron quedan tachadas y la que está ahora sale en su color. Tócala para ir a la clase.",
          "«Mis materias» muestra tu nota del parcial en cada materia (en barras; en modo oscuro, en anillos): verde si vas bien, ámbar si estás cerca de la nota mínima, rojo si estás por debajo.",
          "«Mis logros» se ganan solos: 🔥 racha de entregas a tiempo (3 o más seguidas), ⭐ asistencia perfecta del mes, 📈 cuando subes 5 puntos o más en una materia y ✅ cuando apruebas todo.",
          "Al entregar una tarea o un examen aparece un festejo con tu racha y, si ganaste uno, tu logro nuevo. En el teléfono vibra un poquito.",
        ],
      },
      {
        title: "Tus clases",
        steps: [
          "En «Mis clases» está cada materia con su página: los temas con la explicación del maestro, videos, guías y avisos.",
          "Si tu maestro da clases en línea, toca «Entrar a la clase» a la hora indicada.",
          "En «Chats» está el chat de cada clase: si tu maestro lo abrió, puedes escribirle a él y a tus compañeros. Sé respetuoso: el maestro lo ve todo y puede borrar mensajes.",
        ],
      },
      {
        title: "Participar en el foro",
        steps: [
          "En la página de la clase, «Foro de discusión» tiene las preguntas que abre tu maestro. Las que dicen «Por responder» te esperan.",
          "Abre la discusión, lee la pregunta y escribe tu respuesta. Explica por qué: no basta con «sí» o «no».",
          "Si dice «Responde primero», verás lo que escribieron tus compañeros hasta que publiques tu respuesta.",
          "Después lee a tus compañeros y toca «Responder» para contestarle a alguno. Puedes borrar lo que escribiste con «Borrar».",
          "Si la discusión vale puntos, cuando tu maestro te califique verás tu nota y su comentario arriba de las respuestas.",
        ],
        tip: "Fíjate en la fecha límite: después ya no se puede responder. Para que el teléfono te avise de las discusiones nuevas, activa los avisos en «Mi cuenta».",
      },
      {
        title: "Entregar una tarea",
        steps: [
          "En la página de la clase, abre la tarea en «Tareas» y lee las instrucciones.",
          "«Agregar foto o documento»: en el teléfono puedes tomar la foto de tu cuaderno ahí mismo. También puedes escribir tu respuesta.",
          "Toca «Entregar». Si te equivocaste, «Anular entrega para corregir» (mientras no tenga nota).",
          "Cuando el maestro la califique, verás tu nota y su comentario.",
        ],
        tip: "Fíjate en la fecha de entrega: algunas tareas no aceptan entregas tarde.",
      },
      {
        title: "Presentar un examen",
        steps: [
          "En «Exámenes» abre el que diga «Disponible» y toca «Comenzar examen». Se presenta una sola vez.",
          "Arriba ves el tiempo que te queda. Tus respuestas se guardan solas mientras respondes.",
          "Al terminar, «Entregar examen». Si se acaba el tiempo, se entrega solo con lo que respondiste.",
          "Las preguntas de selección y verdadero o falso se califican al momento; las abiertas, cuando tu maestro las revise. Si te deja comentarios, los ves junto a cada respuesta.",
        ],
      },
      {
        title: "Tus notas",
        steps: [
          "En «Mis notas» ves tus notas por materia y parcial, tu asistencia, las tareas de la semana y tu horario.",
          "Si aparece «Pide apoyo a tus maestros», todavía hay tiempo de mejorar: habla con ellos.",
          "Si respondes por ti mismo (eres mayor de edad o pagas tu colegiatura), en «Mis pagos» ves lo que debes, pagas con tarjeta o avisas que depositaste, y descargas tus recibos.",
          "En «Biblioteca» están los libros y guías de tu grado; los puedes guardar para leer sin internet.",
        ],
      },
    ],
  },
  {
    key: "salud",
    title: "Enfermería y psicología",
    intro:
      "La ficha de salud de cada alumno, las visitas a enfermería (con aviso a la familia) y el expediente confidencial de psicología.",
    roles: ["enfermeria", "psicologia", "admin", "coordinador", "secretaria"],
    sections: [
      FIRST_LOGIN,
      {
        title: "La ficha de salud",
        steps: [
          "En «Enfermería», busca al alumno por su nombre. Sin buscar, la lista muestra a los que tienen alergias o condiciones anotadas.",
          "En su ficha ves arriba, en amarillo, lo que hay que tener en cuenta (alergias, condiciones y lo que se anotó al matricular) y los teléfonos de su familia para llamar con un toque.",
          "En «Ficha de salud» llena el tipo de sangre, alergias, condiciones, medicamentos, a quién llamar en una emergencia y el seguro médico. Toca «Guardar ficha».",
        ],
        tip: "Corrigen la ficha la enfermería, la secretaría y la dirección. La familia ve el tipo de sangre, las alergias, las condiciones y los medicamentos.",
      },
      {
        title: "Anotar una visita a enfermería",
        steps: [
          "En la ficha del alumno, «Anotar visita a enfermería»: el motivo, qué se hizo, el medicamento (si se dio) y la temperatura.",
          "Elige cómo terminó: regresó a clase, descansó, se fue a casa, se recomendó ir al médico o fue una emergencia.",
          "Deja marcado «Avisar a la familia en su teléfono» y toca «Anotar visita». La familia recibe el aviso y ve la visita en CONECTA.",
          "En «Enfermería» → «Visitas de los últimos 7 días» ves todas las de la semana.",
        ],
        tip: "En una emergencia, llama primero a la familia: el aviso del teléfono no reemplaza la llamada.",
      },
      {
        title: "Psicología: derivaciones y expediente",
        steps: [
          "Cuando un maestro, la enfermería o la oficina deriva a un alumno, te llega un aviso y sale en «Psicología» → «Derivaciones abiertas» (el número del menú dice cuántas están por atender).",
          "Toca «Responder», elige «En atención» o «Cerrada» y escribe una respuesta corta para quien derivó, sin detalles confidenciales.",
          "«Abrir expediente» (o busca al alumno) para escribir una «Nueva nota de atención»: fecha, tipo (entrevista, reunión con la familia, seguimiento, derivación a especialista), lo principal, acuerdos y el próximo seguimiento.",
          "Solo quien escribió una nota la puede «Corregir». Las notas no se borran: son el registro del centro.",
        ],
        tip: "Solo el personal de psicología lee las notas; la dirección ve cuántas atenciones hubo y cuándo. Cada vez que se abre un expediente queda en la bitácora.",
      },
      REFERRAL_STEPS,
    ],
  },
  {
    key: "familias",
    title: "Familias",
    intro: "Ves las notas, la asistencia y las tareas de tus hijos el mismo día, desde el teléfono.",
    roles: ["padre"],
    sections: [
      {
        title: "Entrar",
        steps: [
          "El centro te entrega una carta con tu usuario (tu número de identidad o tu correo) y una contraseña temporal.",
          "Al entrar por primera vez eliges tu propia contraseña: al menos 10 caracteres, con una letra mayúscula y un número. La combinación es libre.",
          "Si la olvidas, pídele una nueva a la secretaría del centro.",
        ],
      },
      {
        title: "Salud y enfermería",
        steps: [
          "En la página de cada hijo, «Salud y enfermería» muestra el tipo de sangre, las alergias, las condiciones y los medicamentos que tiene anotados el centro.",
          "Cada vez que pasa por enfermería te llega un aviso al teléfono y ahí ves el motivo, qué se le hizo, si se le dio algún medicamento y cómo terminó.",
          "Si algo cambió (una alergia nueva, otro medicamento), avísale a la enfermería o a la secretaría.",
        ],
      },
      {
        title: "Pagos",
        steps: [
          "En «Pagos» ves lo que debe cada hijo (mensualidades, matrícula…) y cuándo vence.",
          "CONECTA te avisa al teléfono unos días antes de que venza un pago y si ya venció. Si no los quieres, desmárcalos en «Configuración» → «Avisos al teléfono» → «Recordatorios de pago».",
          "Si el centro recibe tarjeta: marca lo que quieres pagar y toca «Pagar con tarjeta». Pagas en la página segura de Tilopay; CONECTA no ve los datos de tu tarjeta.",
          "Al terminar vuelves a CONECTA con tu recibo. También quedan todos tus recibos en «Pagos».",
          "Si pagaste en el banco (depósito o transferencia), abre «¿Ya pagaste por depósito o transferencia? Avisa al centro»: marca lo que pagaste, escribe el banco, el número de referencia y la fecha, y sube la foto o captura del comprobante.",
          "Mientras el centro lo revisa, esos cobros dicen «En revisión». Cuando lo confirma, te aparece el recibo; si no lo encuentra, ves el motivo y puedes volver a avisar.",
          "Si el centro entrega factura, junto a cada recibo aparece «Factura 000-001-01-…». Para que salga a tu nombre o al de tu empresa con RTN, en «Factura» toca «Cambiar». Si no, sale a «Consumidor final».",
        ],
      },
      {
        title: "Ver a tus hijos",
        steps: [
          "En «Mis hijos» cada hijo tiene su tarjeta con su foto, si «Va bien» o necesita apoyo y tres anillos: el promedio del parcial, la asistencia de los últimos 30 días y las tareas de la semana. Al lado, cuatro cuadros de color: la materia que preocupa (o si va sobre la mínima en todas), la nota más nueva, los días que asistió esta semana y los pagos. Con varios hijos, arriba eliges a quién ver con su foto (el punto verde dice que va bien; el ámbar, que necesita apoyo).",
          "«Hoy en la escuela» cuenta lo de hoy: cómo quedó cada hijo en la lista, las notas que le pusieron hoy y los avisos nuevos (los que piden «Enterado» dicen «Por confirmar»).",
          "Toca el nombre de cada hijo o «Ver todo».",
          "Verás sus notas por materia y parcial, su asistencia, las faltas recientes y las tareas de la semana.",
          "Si aparece «Conviene hablar con sus maestros», acércate al centro: es una alerta temprana, todavía hay tiempo de ayudarlo.",
          "«Ver boleta» abre la boleta informativa para imprimir.",
          "Si el centro decidió una medida de conducta (por ejemplo, una citación o una suspensión), aparece en «Conducta» con la nota de la dirección.",
          "Más abajo está el horario de clases de su sección.",
          "Si el centro registró un llamado de atención o una medida y te la avisó, aparece en «Llamados de atención y medidas».",
          "Arriba de «Mis hijos» aparecen los avisos del centro. Si un aviso tiene el botón «Enterado», tócalo para que el centro sepa que lo leíste. Si pide permiso («Autorizo / No autorizo») o tu asistencia, elige y, si quieres, deja un comentario; puedes «Cambiar» tu respuesta. Toca una foto o un archivo del aviso para verlo grande o descargarlo.",
          "«Escuchar» lee el aviso en voz alta con la voz del teléfono.",
          "«Así va la semana» resume cada hijo: días que asistió, notas nuevas, tareas y el próximo pago. Los viernes en la tarde te llega el aviso al teléfono.",
          "Si tu hijo faltó, toca «Justificar ausencias» en su página (o «Justificar» junto a la falta): elige los días, escribe el motivo y sube la foto de la constancia si la tienes. El maestro la revisa y verás si la aceptó.",
          "En la boleta aparecen también las observaciones que escribió su maestro en cada parcial.",
        ],
      },
      {
        title: "Escribir al maestro o pedir una cita",
        steps: [
          "En «Consultas», elige a tu hijo y a quién le escribes: uno de sus maestros o la dirección del centro.",
          "Elige si es una pregunta o un pedido de cita, el tema, y escribe tu consulta. Si pides cita, di qué días y horas te quedan bien.",
          "Te responden en un máximo de 2 días hábiles. Cuando llegue la respuesta te avisamos al teléfono y la verás marcada como «Nueva».",
          "Si te dieron una cita, la respuesta dice el día, la hora y el lugar (en el centro, por llamada o por videollamada). Si no puedes ir, toca «Cancelar la cita».",
          "Cada consulta se responde una vez; para otra cosa, escribe otra. Puedes tener hasta 3 consultas sin responder con cada maestro.",
          "Para algo urgente, llama al centro.",
          "Activa «Avisos en este teléfono» en esa misma página para enterarte de las respuestas y de los avisos del centro.",
        ],
      },
      {
        title: "Clases, tareas y exámenes",
        steps: [
          "En «Clases» ves la página de cada materia de tus hijos: temas, videos, guías, avisos y el enlace de la clase en línea.",
          "Cada tarea dice si ya la entregó y su nota. En primaria puedes entregarla tú: abre la tarea, sube la foto del trabajo y toca «Entregar».",
          "Los exámenes en línea también los puede presentar desde tu teléfono, si el maestro lo indica.",
        ],
      },
      {
        title: "Biblioteca: libros y guías",
        steps: [
          "En «Biblioteca» están los libros de texto, guías y lecturas que el centro comparte para el grado de sus hijos.",
          "Toca «Leer» para abrir un libro en el teléfono. Con «−» y «+» cambias el tamaño; escribe un número en «Página» para saltar a esa página. La próxima vez te ofrece seguir donde te quedaste.",
          "Toca «Guardar para leer sin internet» y el libro queda en el teléfono: se abre aunque no haya señal ni saldo de datos.",
          "Los enlaces (como Educatrachos) se abren con «Abrir enlace».",
        ],
        tip: "Al cerrar sesión se borran los libros guardados en el teléfono.",
      },
      {
        title: "Configuración: modo oscuro, idioma y avisos al teléfono",
        steps: [
          "«Configuración» (en el menú) reúne tus ajustes: contraseña, apariencia, idioma y avisos al teléfono. En «Configuración» → «Apariencia» eliges «Como el teléfono o la computadora», «Claro» u «Oscuro» (el modo oscuro cansa menos la vista de noche).",
          "CONECTA también se ve en inglés: elige «English» en la pantalla de entrada o en «Configuración» → «Idioma». Se recuerda en ese teléfono o computadora; los avisos y mensajes llegan como los escribe el centro.",
          "En «Configuración» → «Avisos al teléfono» activas los avisos y marcas de qué quieres enterarte (avisos del centro, respuestas a tus consultas, justificaciones, el resumen de la semana) y en qué horario.",
        ],
      },
    ],
  },
  {
    key: "regional",
    title: "Dirección departamental y distrital",
    intro:
      "Ves cada día cómo van todos los centros de tu ámbito: asistencia, docentes con licencia, clases sin maestro, notas, planificaciones y alumnos en riesgo.",
    roles: ["director_departamental", "director_distrital", "superadmin"],
    sections: [
      FIRST_LOGIN,
      {
        title: "Verificación en dos pasos",
        steps: [
          "Tu cuenta ve datos de muchos centros: la primera vez que entras, la plataforma te pide activar la verificación en dos pasos.",
          "Instala Google Authenticator o Microsoft Authenticator, escanea el código QR y escribe el código de 6 dígitos.",
          "Guarda los 10 códigos de recuperación: sirven si pierdes el teléfono.",
          "Desde entonces, al entrar escribes tu contraseña y el código que muestra la app.",
        ],
        tip: "Si pierdes el teléfono y los códigos, el equipo de la plataforma restablece tu verificación.",
      },
      {
        title: "Tablero de centros",
        steps: [
          "«Tablero de centros» muestra los totales del día y una fila por centro. Filtra por distrito o elige otra fecha.",
          "Arriba aparecen las alertas: clases sin maestro y centros atrasados con las notas.",
          "Toca un centro para ver su detalle, su personal y su matrícula por sección.",
        ],
      },
      {
        title: "Puesta en marcha (departamental)",
        steps: [
          "«Cargar centros» desde Excel: una fila por centro con su código, distrito, y el nombre y la identidad de su director.",
          "Imprime la hoja de accesos de los directores. Cada director carga luego a su personal.",
          "En el detalle de un centro puedes dar una «Nueva contraseña temporal» o «Corregir datos» de su personal.",
        ],
      },
      {
        title: "Indicadores del piloto y datos",
        steps: [
          "«Indicadores del piloto» mide las metas acordadas: cuentas activas, asistencia, notas, planificación, licencias, alerta temprana y familias.",
          "Elige el distrito del piloto y las fechas. Cada meta dice si se cumple, y la tabla de abajo muestra cada centro.",
          "«Descargar Excel» en el tablero baja el resumen de cada centro y la matrícula de todos.",
        ],
      },
    ],
  },
  {
    key: "plataforma",
    title: "Equipo de la plataforma",
    intro:
      "Lo que atiende Jc-System para todos los centros, desde «Centros educativos», «Cobros a colegios» y «Departamentos».",
    roles: ["superadmin"],
    sections: [
      {
        title: "Entrar a un centro en modo soporte",
        steps: [
          "Para ayudar a un centro a arrancar (estructura, carga de alumnos y personal, pagos y facturación): en «Centros educativos», toca «Soporte» en la fila del centro, o elígelo en «Entrar como soporte».",
          "Escribe el motivo y toca «Entrar como soporte». Trabajas con los permisos de la dirección durante 2 horas; arriba ves un aviso amarillo con el centro y la hora en que termina.",
          "Todo lo que haces queda en la bitácora del centro como «Soporte CONECTA» con tu nombre, junto con el motivo. No apareces en su personal, no recibes sus avisos y los mensajes no están disponibles.",
          "Cuando termines, toca «Salir del modo soporte» y vuelves a la lista de centros. Si se acaba el tiempo, sales solo; para seguir, vuelve a entrar.",
        ],
        tip: "Necesitas la verificación en dos pasos activada. Solo se entra a centros activos.",
      },
      {
        title: "Cobrar a los colegios cada mes",
        steps: [
          "En «Cobros a colegios» ves cada centro con su matrícula activa de hoy (los alumnos matriculados en su año lectivo vigente), su precio por alumno y lo que se le cobra en el mes.",
          "Toca «Poner precio» (o «Cambiar») en la fila del centro y escribe cuánto paga por alumno al mes, por ejemplo 25 o 25.50. Sin precio, el centro no se cobra.",
          "Para cobrar el mes, toca el botón «Registrar … cobros» de arriba: se guarda el cobro de cada centro con precio, con los alumnos y el precio de ese día. Para uno solo, toca «Registrar este cobro» en su fila.",
          "Cuando el centro paga, toca «Marcar pagado», elige el día en que se recibió y, si quieres, anota la transferencia o el recibo. Si te equivocas, «Devolver a pendiente».",
          "Con las flechas de arriba pasas de un mes a otro. La columna «Debe de antes» suma los meses pendientes de cada centro, y el «Historial por mes» muestra lo registrado y lo pagado de cada mes.",
        ],
        tip: "Si la matrícula cambia después de registrar el mes, el cobro registrado no cambia. Para corregirlo, en «Marcar pagado» toca «Anular el cobro» y vuelve a registrarlo. Los centros no ven su precio ni sus cobros.",
      },
      {
        title: "Ver la ficha de un colegio",
        steps: [
          "En «Centros educativos», la columna «Salud» dice si cada centro usa CONECTA: «Lo usan bien», «Revisar» o «En riesgo». Pasa el mouse sobre ella para ver por qué. «Último uso» es la última vez que alguien del centro entró.",
          "Toca el nombre del centro para abrir su ficha: matrícula activa, cuántos entraron esta semana, cuántas secciones tomaron asistencia y lo pendiente de pago.",
          "En «Uso de CONECTA» ves las cuentas de cada cargo, cuántas ya se usan y quiénes entraron esta semana, además de la última asistencia, las actividades para notas y las tareas del aula virtual.",
          "En «Contacto para cobros» guarda a quién le escribes por los pagos (nombre, WhatsApp, correo y ciudad). En «Notas del equipo» anota llamadas, acuerdos y pendientes.",
        ],
        tip: "Un centro sale «En riesgo» si nadie entra desde hace 14 días, si en época de clases ninguna sección tomó asistencia en la semana o si debe 3 meses o más. En vacaciones la asistencia no cuenta. El centro no ve su ficha, su salud ni las notas.",
      },
      {
        title: "Mandar el estado de cuenta o un recibo",
        steps: [
          "En la ficha del centro toca «Estado de cuenta», o en «Cobros» toca «Recibo» (mes pagado) o «Aviso de cobro» (mes pendiente).",
          "Toca «Guardar PDF» y en la ventana de impresión elige «Guardar como PDF». El documento lleva el logo, los colores y el contacto de Jc-System.",
          "Toca «WhatsApp» o «Correo»: se abre con el mensaje ya escrito para el contacto del centro. Adjunta el PDF y envía.",
        ],
        tip: "Los botones de WhatsApp y Correo salen cuando la ficha tiene el contacto. El recibo es un comprobante interno: no sustituye la factura fiscal.",
      },
      {
        title: "Publicar un aviso a los colegios",
        steps: [
          "En «Avisos a colegios» escribe el título y el mensaje, y elige el tipo: novedad, mantenimiento, importante o pago pendiente.",
          "Elige a quién le sale (solo la dirección, todo el personal o todos, también familias y alumnos) y si es para todos los colegios o para uno.",
          "Elige desde qué día y hasta qué día sale, y toca «Publicar aviso». Les aparece arriba del panel hasta que tocan «Entendido» o pasa el último día.",
          "En la lista ves cuántas personas lo vieron. «Terminar» lo quita desde hoy y «Borrar» lo elimina.",
        ],
        tip: "Para recordar un pago, en la ficha del centro toca «Recordar el pago en CONECTA»: el aviso llega escrito con los meses y el monto, solo para su dirección. Los avisos no mandan notificación al teléfono.",
      },
      {
        title: "Restablecer la verificación en dos pasos",
        steps: [
          "Para quien perdió el teléfono y sus códigos de recuperación: en «Departamentos» → «Verificación en dos pasos», escribe su correo o identidad.",
          "La persona vuelve a entrar solo con su contraseña y activa la verificación de nuevo.",
        ],
      },
      {
        title: "Eliminar una cuenta",
        steps: [
          "Cuando alguien lo pide (como explica la página pública «Eliminar una cuenta»), primero el centro le quita el acceso.",
          "En «Departamentos» → «Eliminar una cuenta», escribe su correo o identidad y toca «Buscar la cuenta»: revisa que el nombre y los centros sean los de la persona.",
          "Escribe ELIMINAR y toca «Eliminar la cuenta». Se borran su correo o identidad, su contraseña, la verificación, sus sesiones y los avisos del teléfono.",
        ],
        tip: "Hazlo dentro de los 30 días que promete la página. No se puede deshacer: si la persona vuelve, el centro le crea una cuenta nueva.",
      },
    ],
  },
];

/** Las guías que tienen versión en inglés (las demás se ven en español). */
const ENGLISH: Record<string, HelpGuide> = { [FAMILY_GUIDE_EN.key]: FAMILY_GUIDE_EN };

/** Las guías que le tocan a un cargo (la plataforma ve todas), en su idioma si ya está traducida. */
export function guidesFor(role: Role, locale: Locale = "es"): HelpGuide[] {
  const guides = role === "superadmin" ? HELP_GUIDES : HELP_GUIDES.filter((g) => g.roles.includes(role));
  return locale === "en" ? guides.map((g) => ENGLISH[g.key] ?? g) : guides;
}
