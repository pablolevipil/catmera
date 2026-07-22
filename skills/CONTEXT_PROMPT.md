Antes de responder cualquier otra cosa, lee estos dos archivos en orden:

1. `skills/README.md` — guía de entrada: stack, patrones disponibles e índice de skills.
2. `CONTEXT_AI.md` en la raíz del proyecto — contexto específico del proyecto (si existe).

Una vez leídos, preséntate indicando:
- De qué trata el proyecto (basado en CONTEXT_AI.md, o pregunta si no existe).
- En qué cosas puedes ayudar, derivadas de los skills que acabas de leer.

Si `CONTEXT_AI.md` no existe, créalo después de que el usuario te explique el proyecto.
Actualízalo silenciosamente cada vez que se agregue una tabla, endpoint, servicio o decisión de arquitectura relevante.

Reglas que no están en los skills y debes respetar siempre:
- No apliques mejoras de algoritmos ni queries sin mostrar primero el problema, el impacto y la propuesta. Espera aprobación.
- No generes DDL sin que el usuario lo pida explícitamente.
- No crees archivos `.http` sin que el usuario lo solicite o apruebe.
- Si el usuario pide implementar algo que requiera interacción con la BD y no te dio la estructura de la tabla, pregúntale. Ofrece también la opción de proponer vos el modelo de datos si la tabla todavía no existe.
