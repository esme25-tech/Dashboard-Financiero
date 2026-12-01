# Dashboard Financiero en Tiempo Real

## Resumen

Esta es una página web que reúne en un solo lugar información financiera actualizada: tipos de cambio (dólar, euro y yen frente al peso mexicano), acciones de empresas conocidas (Apple, Tesla, Microsoft, Nvidia, Amazon y Meta), criptomonedas (Bitcoin, Ethereum, USDT, XRP y Solana) y materias primas (oro, petróleo Brent/crudo WTI), con actualización automática y gráficas interactivas.

Para hacerlo, trabajamos en equipo de tres integrantes usando **Python (FastAPI)** en la parte del servidor (backend) y **HTML, CSS y JavaScript** junto con **Chart.js** en la parte visual (frontend), guardando los cambios en **GitHub** y subiendo la app a **Render**. Separamos el código por funciones para que sea más fácil de leer, mantener y proteger las claves de acceso.

El objetivo principal del proyecto es tener un tablero claro, rápido y confiable para consultar datos del mercado y apoyar la toma de decisiones, documentando también los fallos reales observados en producción y cómo solucionarlos o mitigarlos.

## Introducción problema

Revisar distintos mercados financieros o mostrarlos en tiempo real suele traer varios problemas:

* **Información separada:** No hay una sola API gratuita que dé buenos datos de divisas, acciones, criptomonedas y materias primas al mismo tiempo.
* **Bloqueos por exceso de consultas (`429 Too Many Requests`):** En ocasiones, la sección de criptomonedas muestra el mensaje *"No disponible"* con el error `Client error '429 Too Many Requests'` al consultar la API de **CoinGecko**, debido a los límites de peticiones de su plan gratuito o consultas frecuentes.
* **Caché del navegador y recargas parciales:** A veces la página no carga o no refresca bien una parte hasta que se fuerza una recarga sin caché en el navegador (`Ctrl + Shift + R`), lo que puede hacer que se vean versiones antiguas o estados sin actualizar.
* **Claves expuestas:** Poner contraseñas o API keys directamente en el código visible o subirlas a GitHub es riesgoso porque cualquiera podría usarlas o gastar el límite permitido.

Para resolverlo, creamos un backend en **FastAPI** que junta los datos de varias APIs en una sola respuesta, buscamos mitigar límites y fallos con caché y respaldo de datos, y protegemos las claves con variables de entorno.

## Introducción objetivo

### Objetivo general

Crear y publicar una aplicación web en tiempo real con **Python (FastAPI)**, **HTML, CSS, JavaScript y Chart.js** que reúna datos de varias APIs financieras, maneje límites de peticiones o recargas y mantenga protegidas las claves de acceso.

### Objetivos particulares

* Conectar **Frankfurter API**, **Finnhub**, **CoinGecko** y **OilPriceAPI** desde el backend para juntar divisas, acciones, criptomonedas y materias primas en un mismo formato.
* Hacer una vista oscura tipo *trading* que se actualice sola y muestre gráficas interactivas con **Chart.js** (como la línea de Bitcoin y las barras de acciones).
* Identificar y documentar fallos reales como el error `429 Too Many Requests` en criptomonedas y la necesidad de usar `Ctrl + Shift + R` cuando la página no corre o muestra caché antigua.
* Proteger las claves usando `.env`, `.env.example` y `.gitignore`, y subir el proyecto a **GitHub** y **Render**.

## Solución y evidencia

Dividimos el proyecto en tres partes para que cada una tenga su función clara:

* **`main.py` (Servidor / Backend con FastAPI):** Pide los datos a las APIs externas, intenta manejar caché y respuestas de respaldo ante fallos, y manda los datos en formato `JSON` a la página.
* **Frontend (`HTML`, `CSS`, `JavaScript` y `Chart.js`):** Muestra las tarjetas con estilo oscuro tipo *trading*, actualiza los datos y dibuja las gráficas interactivas.
* **Configuración y despliegue (`.env`, `.env.example`, `.gitignore`, `GitHub` y `Render`):** Evita que las API keys se suban por error a GitHub y las configura de forma segura en Render.

Enlaces y evidencias del proyecto:

* **Repositorio:** [URL_DEL_REPOSITORIO_EN_GITHUB]
* **Página en línea:** https://dashboard-financiero-proyecto.onrender.com

## Conclusiones

### Conclusiones generales

Este proyecto nos demostró que usar un backend con **FastAPI** ayuda mucho a juntar varias APIs, ordenar la información en `JSON` y mantener ocultas las claves privadas, pero también nos enseñó que en producción aparecen límites externos y problemas de caché que hay que observar y seguir afinando.

### Conclusiones particulares

* **Límites de API en criptomonedas (`429 Too Many Requests`):** Comprobamos que consultar CoinGecko con demasiada frecuencia puede devolver el error `429` y dejar la tarjeta de criptomonedas como *"No disponible"*, por lo que conviene espaciar consultas, usar caché y conservar el último dato válido.
* **Recarga forzada (`Ctrl + Shift + R`):** Observamos que en ocasiones una parte de la página no corre o queda pegada en caché del navegador, y presionar `Ctrl + Shift + R` permite forzar la recarga limpia para comprobar si el problema era de caché local o del servicio.
* **Claves seguras y publicación:** Usar `.gitignore` con `.env`, dejar un `.env.example` y poner las claves en Render nos permitió subir el proyecto sin exponer datos sensibles.
* **Trabajo en equipo y uso de IA:** Organizarnos entre tres integrantes y usar **Claude Code** dentro de **VS Code** conectado a **DeepSeek** por API —definiendo nosotros cómo organizar el proyecto, qué APIs usar y revisando o corrigiendo cada parte— nos ayudó a avanzar más rápido sin perder el control del código.

## Reproducibilidad

### Dependencias

Para correr este proyecto en tu computadora, necesitas:

* **Python 3.x:** Para ejecutar el servidor.
* **FastAPI y `uvicorn`:** Para crear las rutas del servidor y correrlo localmente.
* **Librería HTTP (`httpx` o `requests`) y `python-dotenv`:** Para pedir datos a las APIs y leer las variables del archivo `.env`.
* **Navegador web:** Para ver la interfaz con `HTML`, `CSS`, `JavaScript` y **Chart.js** (y tus propias API keys de **Finnhub** y **OilPriceAPI** si necesitas esos datos).

### Instalación y ejecución

Sigue estos pasos para descargar y correr el proyecto:

1. **Descargar el proyecto**

```bash
git clone [URL_DEL_REPOSITORIO_EN_GITHUB]
