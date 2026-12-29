[English](ACCESSIBILITY.md) | **Español**

# Rift Pong · Fase 9.2 — Accesibilidad y usabilidad

Se mantiene la aplicación web de escritorio, el modo local e individual, las salas online de dos personas, la física compartida y la convención visual de los botones. No se añaden cuentas, ranking, música ni dependencias de ejecución.

## Funciones y controles predeterminados

| Contexto | Subir | Bajar | Pausa |
|---|---|---|---|
| Local individual | W o ↑ | S o ↓ | Esc o Enter |
| Local, jugador 1 | W | S | Esc |
| Local, jugador 2 | ↑ | ↓ | Enter |
| Online (cada jugador) | W o ↑ | S o ↓ | Esc o Enter |

- Menús: Tab / Mayús+Tab, flechas ↑/↓ y W/S; ←/→ y A/D ajustan deslizadores y permiten navegar lateralmente entre botones de la misma fila. En Accesibilidad, A/D ajustan también los selectores. Las letras W/A/S/D se pueden desactivar juntas, sin desactivar las flechas. Enter o espacio activan el botón enfocado. Esc permite volver/cerrar cuando corresponde. El contorno amarillo distingue los controles enfocados mediante teclado. El Canvas no muestra un marco exterior en ninguna escena, incluidos pausa y reconexión. Al entrar explícitamente en la arena con Tab, se muestra un indicador compacto de teclado activo.
- En la pausa, Enter activa el botón enfocado; al abrir la pausa, se selecciona Continuar. El chat y los campos de nombres/código conservan la escritura y la activación HTML nativa. WASD (y las demás letras), las cuatro flechas y espacio editan el texto sin cambiar el foco; Tab/Mayús+Tab cambia de control. Enter confirma la acción principal o pasa al siguiente campo vacío si existe; Esc vuelve a la pantalla anterior.
- Configuración → Accesibilidad → Controles → Personalizar controles permite configurar hasta dos teclas por acción, por modo. No se permite una acción sin tecla ni repetir una tecla en un mismo perfil o entre los dos perfiles locales simultáneos. Seleccionar Guardar controles; Restablecer recupera las teclas iniciales. Los cuatro perfiles se editan por separado y los cambios sin guardar se conservan al cambiar de perfil. Los conflictos se señalan inmediatamente, con tecla, perfil y acción; no se guardan hasta resolverlos. Los perfiles de modos independientes pueden reutilizar teclas.
- El ratón puede mover la pala propia en individual y online si se activa la opción y la arena tiene el foco. La velocidad permanece limitada a la del modo correspondiente. No se aplica al modo local de dos jugadores.
- Local y online comparten el fondo, título, tipografía, contornos, campos de alias, estado de validación y controles de teclado. Local: nombre opcional de hasta 16 caracteres por jugador; usa las mismas reglas de alias que el modo online. Los alias se conservan al reiniciar o volver a jugar una partida y se muestran en marcador y resultado. No hay un login ni credenciales.

## Pantalla de accesibilidad

Accesibilidad usa el mismo fondo, título, contornos y geometría de Configuración, con cuatro apartados: lectura por voz, visión y movimiento, controles y orientación sonora. Las casillas se activan con Enter o Espacio. Las flechas verticales y W/S recorren los controles, las horizontales y A/D ajustan los valores; Tab y Mayús+Tab mantienen la navegación estándar. Esc o Volver regresan al apartado anterior, y en el menú de accesibilidad regresan a Configuración. El panel mantiene controles HTML semánticos, con scroll interno si la ampliación de texto lo requiere.

## Narración integrada

- F2 o el botón Voz · F2 activan y desactivan la narración, sin instalar un lector de pantalla. Por defecto está desactivada. La primera interacción ofrece una breve indicación de F2; no se promete reproducción automática sin interacción.
- Implementada con Web Speech API y la voz disponible en el navegador (es-ES/en-US). La síntesis puede depender de voces del sistema operativo o del proveedor del navegador y no está garantizada si no hay voz compatible. La aplicación no incorpora un motor TTS propio ni envía audio desde el backend.
- Lee el contexto de la pantalla, controles enfocados, valores de selección y estados de partida, marcador, resultados, conexión y avisos. Los nuevos mensajes de chat se leen solo si se activa su opción y el chat está visible; el historial no se reproduce en bloque.
- Volumen y velocidad independientes del audio del juego. Prioridades para no superponer narraciones; se conserva un mensaje pendiente cuando otro más importante está en curso.
- Se mantienen botones, formularios, etiquetas accesibles, regiones de estado y navegación nativa para tecnologías de asistencia externas. La narración integrada complementa, no sustituye, estas interfaces.

## Visión, sonido y movimiento

- Paletas original (cian/rosa rojizo), protanopía, deuteranopía y tritanopía. Los colores alternativos cambian la identidad de los jugadores, no la semántica de los botones.
- Las palas mantienen una marca (jugador 1) y dos (jugador 2), además de su posición y sus nombres. En paletas alternativas/contraste también se identifican portales mediante marcas.
- Alto contraste: fondos más oscuros y texto reforzado. El ajuste 100/110/120 % amplía textos de Canvas y partes HTML; no equivale por sí mismo a cumplir el criterio WCAG de ampliación al 200 %.
- Reducir movimiento: preferencia del sistema, activado o desactivado; limita partículas, estelas, pulsos y fundidos decorativos, sin detener la pelota ni modificar las reglas.
- Avisos visuales opcionales: golpes, rebotes, puntos, portales, pausa, fin de partida.
- Orientación sonora experimental con Web Audio API: posición horizontal mediante panorama estéreo, altura de pelota mediante tono, frecuencia de pulsos según distancia a la pala; tono de referencia de pala y portales. Volumen independiente; en local de dos jugadores se escoge la pala de referencia. Se recomienda probar con auriculares. El juego no se declara jugable en igualdad de condiciones sin visión.

## Validación de la fase

Referencia técnica: WCAG 2.2 (https://www.w3.org/TR/WCAG22/) y heurísticas de usabilidad de Nielsen. Son referencias para evaluación, no certificación de conformidad. Se preserva el idioma del navegador (español si es es, inglés en otros casos).

Ejecutar en la raíz:
```bash
npm ci
npm test
npm run build
npm run server
# En otra terminal:
npm run dev
```

Comprobaciones manuales de referencia para la validación con usuarios (fase 10.3):
- Visual: original y tres alternativas, contraste de textos/estados, identidad de palas/portales, textos largos en español e inglés, zoom del navegador y tamaños de ventana de PC. Contraste medido con herramientas y comprobación de ampliación/reflujo.
- Motora: navegar sin ratón desde una pestaña recién abierta, tabular hacia delante y atrás; activar W/A/S/D y desactivarlo; ajustar todos los volúmenes, la velocidad de voz y los selectores con A/D; validar campos de texto y chat; remapear, guardar, recargar, probar conflictos y restablecimiento; probar ratón opcional y teclas breves.
- Auditiva: silenciar efectos; comprobar puntos, rebotes, portales, pausa y victoria con avisos visuales; confirmar que estados importantes no dependan del sonido.
- Cognitiva: instrucciones de controles y alias, coherencia semántica de botones, comprensión de errores, pausa y recuperación; probar reducción de movimiento y ampliación.
- Voz: desde inicio, activar mediante F2, navegar por menús, pasar por configuración, local y online. Comprobar voces ES/EN, volumen, velocidad, ausencia de solapamiento, lectura de números y nombres, chat opcional y funcionamiento cuando no hay voces.
- Orientación: auriculares estéreo, distintos niveles de volumen, experimentar orientación sin depender del color; validar con usuarios ciegos o con baja visión y recoger sus dificultades. No dar por resuelto el modo no visual antes de esta evaluación.
- Online: dos navegadores, nombres, sala de espera, chat, pausa sincronizada, reconexión, victoria/derrota y revancha. Probar reanudación remota cuando Accesibilidad está abierta. Comprobar que los ajustes del cliente no alteren las reglas del servidor.
- Validación con usuarios: tareas concretas, tiempo, errores, percepción de control, fatiga, satisfacción, sugerencias; incluir las distintas necesidades de accesibilidad y corregir problemas observados.

Las pruebas automatizadas no sustituyen la evaluación de voz real, percepción de colores, utilidad de señales sonoras, tecnologías de asistencia ni usuarios reales.
