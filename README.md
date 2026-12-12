# La campaña · El juego electoral de estrategIA

[**Jugar en el navegador**](https://elcontemplador.github.io/la-campana/) · [**Ver el videotutorial**](https://elcontemplador.github.io/la-campana/tutorial/)

Diez turnos para ganar escaños. Una noche para pactar el Gobierno. Partidos, personajes y campañas son ficticios.

## Tu primera partida

Pulsa **Crear mi candidatura**, elige un partido y selecciona **Jugar con este equipo**. Al responder la noticia, tu decisión se aplica al momento. En el mapa puedes cambiar de plan hasta pulsar **Jugar el turno**.

¿Prefieres verlo antes? Pulsa **Ver cómo se juega** en la portada o en **Cómo jugar**. El vídeo dura 3 minutos y 8 segundos. **Solo el primer turno** hace una pausa a los 82 segundos. Hay siete capítulos, subtítulos, transcripción y control de velocidad. **Volver al juego** te devuelve al punto donde estabas.

## Edición de diciembre

A partir del segundo turno puedes comparar planes cuando el equipo tenga dos alternativas. Tras el recuento, prueba **Negociar punto a punto** para ver quién cambia de voto. Al terminar puedes comprobar qué apoyos tendrías sin una reunión, volver a un turno anterior o guardar tu cartel.

El reto **132 escaños. ¿Te bastan?** te lleva directamente a la investidura y deja tu campaña a salvo.

Se mantiene el guardado en el navegador y las reglas 0.8.5. Para llevarte la partida a otro dispositivo, usa **Guardar** y luego **Importar partida**. Se juega sin cuenta y sin analítica añadida al juego.

## Comprobar la entrega

Con Python 3.10 o posterior y Node.js 24 se pueden ejecutar las pruebas y servir la aplicación en el equipo.

```sh
python scripts/verify_release.py
node --test --test-isolation=none tests/*.test.mjs
python scripts/serve.py
```

Abre <http://127.0.0.1:8765/>. GitHub Actions comprueba el [manifiesto](RELEASE_MANIFEST.json), ejecuta las pruebas incluidas y sirve únicamente `app/` en Pages. El servidor local y la web guardan las partidas por separado.

## Créditos

Una iniciativa de Fernando Nieto Lobato para estrategIA. La [ficha de prueba](docs/PRIMERA_PRUEBA.md) es opcional. Consulta los [créditos y fuentes](app/credits.html), la [licencia de Archivo](app/assets/fonts/Archivo-OFL.txt) y la [licencia de Public Sans](app/assets/fonts/PublicSans-OFL.txt). La narración del tutorial utiliza la voz sintética Riko de Gemini.

Cartografía adaptada © Instituto Geográfico Nacional de España, CC BY 4.0. Países vecinos de Natural Earth, dominio público. El repositorio no incluye una licencia general de reutilización del código, los personajes o los textos.
