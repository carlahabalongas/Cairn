#!/usr/bin/env python3
"""
Impresión en tiempo real de los hexágonos de cookies en la Prusa MINI.

La extensión (extension/background.js) avisa a este programa cada vez que registra un dominio, con el
recuento de cookies por categoría. Este programa dibuja el hexágono de ese dominio en la cama
(un vértice por categoría, con el mismo tamaño relativo que las piezas de la extensión) y lo coloca al lado
del anterior, dejando una separación y aprovechando la cama todo lo posible.

Uso (necesita pyserial: pip install pyserial):
    python3 impresion_hexagonos.py           # abre la página de control en el navegador
    python3 impresion_hexagonos.py --demo    # con una impresora de mentira, para probarlo sin ella

En la página: Conectar → Preparar impresora (calienta y mide la cama) → y a navegar.
Para cerrarlo: Ctrl+C en la Terminal.
"""

import argparse
import collections
import glob
import json
import math
import os
import queue
import re
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PUERTO_WEB = 8033            # la extensión manda los dominios a http://127.0.0.1:8033/imprimir
CARPETA = Path(__file__).resolve().parent
ARCHIVO_AJUSTES = CARPETA / "ajustes_impresion_hexagonos.json"
ARCHIVO_CAMA = CARPETA / "cama_impresion_hexagonos.json"   # piezas ya impresas en la cama

BAUDIOS = 115200
SIN_RESPUESTA_MAX = 180     # s sin oír nada de la impresora (medir la cama tarda)
TEMP_MIN_EXTRUIR = 170
INTERVALO_TEMPERATURA = 2

# Prusa MINI
X_MAX = 180.0
Y_MAX = 180.0
Z_MAX = 180.0
F_XY = 3000
F_Z = 300
F_RETRACCION = 2100
Z_SEGURA = 5.0
TEMP_SONDA = 170

ALTO_CAPA = 0.2
ANCHO_LINEA = 0.4
DIAMETRO_FILAMENTO = 1.75

# Pieza: un vértice por categoría, en el mismo orden que la extensión (comun/categorias.js). Hay dos formas:
#   · «pantalla» (por defecto): la misma que se ve en la extensión. El radio de cada vértice crece con la
#     raíz del número de cookies, 0,22 + 0,11 × √n, con n como mucho 30, y se escala para que el vértice
#     más largo (30 cookies o más) mida «radio_maximo» mm.
#   · «lineal»: radio = (cookies, como mucho 10) + 1, por «escala» mm. Es la forma de las primeras versiones;
#     sirve para terminar una serie de piezas empezada con ella.
ORDEN_VERTICES = ["necesarias", "seguridad", "analitica", "marketing", "personalizacion", "desconocido"]
VALOR_MAXIMO = 10            # forma «lineal»
VALOR_MAXIMO_PANTALLA = 30   # forma «pantalla»
FORMAS = ("pantalla", "lineal")

# Una configuración probada con la que la primera capa se pega bien en la MINI,
# más los ajustes propios de las piezas. Se cambian desde la página.
AJUSTES_INICIALES = {
    "altura": 0.15,           # mm, primera capa
    "flujo": 2.0,
    "velocidad_linea": 10.0,  # mm/s
    "salto_z": 2.0,           # mm que sube para moverse sin arrastrar
    "retraccion": 3.2,        # mm que recoge al acabar de extruir
    "temp_boquilla": 172,
    "temp_cama": 60,
    "temp_espera": 150,
    "forma": "pantalla",      # «pantalla» (como en la extensión) o «lineal»
    "radio_maximo": 22.0,     # forma «pantalla»: mm del vértice más largo (30 cookies o más)
    "escala": 2.0,            # forma «lineal»: mm de radio por cada cookie (el vértice más largo, 22 mm)
    "perimetros": 2,          # contornos concéntricos de cada hexágono
    "capas": 6,               # 0,15 + 5 × 0,2 = 1,15 mm de alto: rígida para despegarla sin que se doble
    "flujo_capas": 1.5,       # plástico de la 2.ª capa en adelante (la 1.ª va aplastada con «flujo»)
    "capa_minima": 8.0,       # s mínimos por capa: en piezas pequeñas espera para que enfríe
    "ventilador": True,       # ventilador de capa a partir de la 2.ª capa
    "separacion": 3.0,       # mm libres entre piezas
    "margen": 8.0,            # mm libres en el borde de la cama
    "repetir": True,          # imprimir otra vez un dominio que ya está en la cama
}
AJUSTES_ENTEROS = ("perimetros", "capas")

M83 = "M83 ; extrusor en modo relativo"


def mm_de_filamento(longitud, flujo):
    seccion_linea = ALTO_CAPA * ANCHO_LINEA
    seccion_filamento = math.pi * (DIAMETRO_FILAMENTO / 2) ** 2
    return longitud * seccion_linea / seccion_filamento * flujo


def buscar_puertos():
    if os.name == "nt":
        # Windows: los puertos son COM3, COM4…; pyserial sabe cuáles hay.
        try:
            from serial.tools import list_ports
            return [p.device for p in sorted(list_ports.comports(), key=lambda p: p.device)]
        except ImportError:
            return []
    patrones = ["/dev/cu.usbserial*", "/dev/cu.wchusbserial*", "/dev/cu.usbmodem*",
                "/dev/ttyUSB*", "/dev/ttyACM*"]
    puertos = []
    for p in patrones:
        puertos += sorted(glob.glob(p))
    return puertos


RE_TEMP = re.compile(r"T:\s*(-?[\d.]+)\s*/\s*(-?[\d.]+).*?B:\s*(-?[\d.]+)\s*/\s*(-?[\d.]+)")
RE_POS = re.compile(r"X:\s*(-?[\d.]+)\s*Y:\s*(-?[\d.]+)\s*Z:\s*(-?[\d.]+)")


# ---------------------------------------------------------------------------
# Comunicación con la impresora
# ---------------------------------------------------------------------------
class ImpresoraUSB:
    """Envía G-code a Marlin con número de línea y checksum y espera cada «ok»."""

    def __init__(self, puerto, registrar, al_leer_temperatura):
        import serial

        self.registrar = registrar
        self.al_leer_temperatura = al_leer_temperatura
        self.ser = serial.Serial(puerto, BAUDIOS, timeout=1)
        self.n = 0
        self.historial = {}
        time.sleep(2)  # al abrir el puerto la placa se reinicia
        self._vaciar_entrada(3)
        self.enviar("M110 N0", numerar=False)

    def _vaciar_entrada(self, segundos):
        fin = time.time() + segundos
        while time.time() < fin:
            linea = self.ser.readline().decode(errors="replace").strip()
            if linea:
                self.registrar(linea, "impresora")
                fin = time.time() + 0.5

    def _escribir(self, n, orden):
        cuerpo = f"N{n} {orden}"
        checksum = 0
        for c in cuerpo.encode():
            checksum ^= c
        self.ser.write(f"{cuerpo}*{checksum}\n".encode())

    def _mirar_temperatura(self, linea):
        m = RE_TEMP.search(linea)
        if m:
            self.al_leer_temperatura(*(float(v) for v in m.groups()))
            return True
        return False

    def enviar(self, orden, numerar=True):
        orden = orden.split(";", 1)[0].strip()
        if not orden:
            return []
        if numerar:
            self.n += 1
            self.historial[self.n] = orden
            self._escribir(self.n, orden)
        else:
            self.ser.write(f"{orden}\n".encode())

        respuesta, reenviar, ultimo, aviso_pausa = [], [], time.time(), False
        while True:
            linea = self.ser.readline().decode(errors="replace").strip()
            if not linea:
                if time.time() - ultimo > SIN_RESPUESTA_MAX:
                    raise RuntimeError(f"La impresora no responde a «{orden}».")
                continue
            ultimo = time.time()
            if linea.startswith("ok"):
                self._mirar_temperatura(linea)
                if reenviar:
                    n = reenviar.pop(0)
                    self._escribir(n, self.historial[n])
                    continue
                return respuesta
            if linea.startswith("Resend:") or linea.startswith("rs "):
                n = int(linea.split(":")[-1].split()[-1].lstrip("N"))
                reenviar = [k for k in range(n, self.n + 1) if k in self.historial]
                continue
            if "busy" in linea:
                if "paused for user" in linea and not aviso_pausa:
                    self.registrar("La impresora está esperando: mira su pantalla.", "aviso")
                    aviso_pausa = True
                continue
            if self._mirar_temperatura(linea):
                continue
            if linea.startswith("Error:"):
                texto = linea[len("Error:"):]
                if "Line Number" in texto or "checksum" in texto.lower():
                    continue
                if "halted" in texto.lower() or "kill" in texto.lower():
                    raise RuntimeError(f"La impresora se ha detenido: {texto}")
                self.registrar(texto, "error")
                continue
            if linea.startswith("!!"):
                raise RuntimeError(f"La impresora se ha detenido: {linea}")
            if linea.startswith("echo:Unknown command"):
                self.registrar(f"La impresora no reconoce «{orden}».", "aviso")
            if "cold extrusion" in linea.lower():
                self.registrar("La boquilla está fría: la impresora no saca plástico.", "aviso")
            respuesta.append(linea)

    def parada_de_emergencia(self):
        try:
            self.ser.write(b"M112\n")
        except Exception:
            pass

    def cerrar(self):
        try:
            self.ser.close()
        except Exception:
            pass


class ImpresoraDemo:
    """Impresora de mentira: responde como Marlin y simula temperaturas, posición y tiempos."""

    LIMITES = {"X": X_MAX, "Y": Y_MAX, "Z": Z_MAX}

    def __init__(self, puerto, registrar, al_leer_temperatura):
        self.registrar = registrar
        self.al_leer_temperatura = al_leer_temperatura
        self.t, self.t_obj, self.b, self.b_obj = 22.0, 0.0, 21.0, 0.0
        self.ultimo = time.time()
        self.relativo = False
        self.e_relativo = False
        self.pos = {"X": 0.0, "Y": 0.0, "Z": 0.0, "E": 0.0}
        self.extruido = 0.0   # filamento empujado en total (negativo = recogido)
        self.registrar("Impresora de demostración conectada (no hay ninguna impresora real).", "aviso")

    def _avanzar_tiempo(self):
        dt, self.ultimo = time.time() - self.ultimo, time.time()
        for actual, obj in (("t", "t_obj"), ("b", "b_obj")):
            a, o = getattr(self, actual), max(getattr(self, obj), 22.0)
            paso = (8.0 if actual == "t" else 2.0) * dt
            setattr(self, actual, a + max(-paso, min(paso, o - a)))
        self.al_leer_temperatura(self.t, self.t_obj, self.b, self.b_obj)

    def enviar(self, orden, numerar=True):
        orden = orden.split(";", 1)[0].strip()
        if not orden:
            return []
        palabras = dict((p[0].upper(), p[1:]) for p in orden.split()[1:] if p)
        cmd = orden.split()[0].upper()
        if cmd in ("M104", "M109"):
            self.t_obj = float(palabras.get("S", palabras.get("R", 0)))
        if cmd in ("M140", "M190"):
            self.b_obj = float(palabras.get("S", 0))
        if cmd in ("M109", "M190"):
            while True:
                self._avanzar_tiempo()
                hecho = abs(self.t - self.t_obj) < 1 if cmd == "M109" else abs(self.b - self.b_obj) < 1
                if hecho or (cmd == "M109" and self.t_obj == 0) or (cmd == "M190" and self.b_obj == 0):
                    break
                time.sleep(0.2)
        # Igual que Marlin 2: G90/G91 cambian también el extrusor; M82/M83 solo el extrusor
        if cmd == "G91":
            self.relativo = self.e_relativo = True
        if cmd == "G90":
            self.relativo = self.e_relativo = False
        if cmd == "M83":
            self.e_relativo = True
        if cmd == "M82":
            self.e_relativo = False
        if cmd == "G28":
            ejes = [k for k in "XYZ" if k in palabras] or list("XYZ")
            for k in ejes:
                self.pos[k] = 0.0
            time.sleep(1.5)
        if cmd == "G29":
            self.registrar("(demo) Midiendo la malla de la cama…", "impresora")
            time.sleep(3)
            self.pos["Z"] = Z_SEGURA
        if cmd == "G92":
            for k in "XYZE":
                if k in palabras:
                    self.pos[k] = float(palabras[k])
        if cmd in ("G0", "G1"):
            dist = 0.0
            for k in "XYZ":
                if k in palabras:
                    v = float(palabras[k])
                    nuevo = self.pos[k] + v if self.relativo else v
                    nuevo = max(0.0, min(self.LIMITES[k], nuevo))  # finales de carrera por software
                    dist = max(dist, abs(nuevo - self.pos[k]))
                    self.pos[k] = nuevo
            if "E" in palabras:
                v = float(palabras["E"])
                delta = v if self.e_relativo else v - self.pos["E"]
                if self.t < TEMP_MIN_EXTRUIR:
                    self.registrar("(demo) echo: cold extrusion prevented", "impresora")
                else:
                    self.extruido += delta
                self.pos["E"] = self.pos["E"] + v if self.e_relativo else v
            f = float(palabras.get("F", 3000)) / 60
            time.sleep(min(max(dist, 1.0) / max(f, 1), 3.0))
        self._avanzar_tiempo()
        if cmd == "M114":
            p = self.pos
            return [f"X:{p['X']:.2f} Y:{p['Y']:.2f} Z:{p['Z']:.2f} E:{p['E']:.2f} Count X:0 Y:0 Z:0"]
        return []

    def parada_de_emergencia(self):
        self.registrar("(demo) Parada de emergencia recibida.", "aviso")

    def cerrar(self):
        pass



# ---------------------------------------------------------------------------
# Geometría de la pieza
# ---------------------------------------------------------------------------
def separacion_contornos(flujo):
    """Distancia entre contornos concéntricos: la línea sale más ancha cuanto más plástico."""
    return ANCHO_LINEA * max(1.0, flujo) * 0.85


def radios_pieza(valores, escala, forma="lineal", radio_maximo=22.0):
    """Radio de cada vértice en mm, con la forma elegida (ver ORDEN_VERTICES)."""
    if forma == "pantalla":
        maximo = 0.22 + 0.11 * math.sqrt(VALOR_MAXIMO_PANTALLA)
        return [radio_maximo * (0.22 + 0.11 * math.sqrt(min(max(float(v), 0), VALOR_MAXIMO_PANTALLA))) / maximo
                for v in valores]
    return [(min(max(int(v), 0), VALOR_MAXIMO) + 1) * escala for v in valores]


def contornos_hexagono(valores, escala, perimetros, flujo, forma="lineal", radio_maximo=22.0):
    """Lista de contornos (cada uno, 6 puntos relativos al centro), de fuera hacia dentro."""
    radios = radios_pieza(valores, escala, forma, radio_maximo)
    paso = separacion_contornos(flujo)
    contornos = []
    for k in range(int(perimetros)):
        # Meter un contorno hacia dentro una distancia d equivale a acercar cada vértice d / cos 30°
        meter = k * paso / math.cos(math.pi / 6)
        if min(radios) - meter < paso / 2:
            break
        contornos.append([((r - meter) * math.cos(2 * math.pi * i / 6),
                           (r - meter) * math.sin(2 * math.pi * i / 6)) for i, r in enumerate(radios)])
    return contornos


def longitud_contornos(contornos):
    """mm que recorre la boquilla extruyendo en una capa de la pieza."""
    return sum(math.dist(c[i], c[(i + 1) % len(c)]) for c in contornos for i in range(len(c)))


def caja(contornos, flujo):
    """Rectángulo (x0, y0, x1, y1) que ocupa la pieza, contando el grosor de la línea."""
    medio = separacion_contornos(flujo) / 2
    xs = [p[0] for p in contornos[0]]
    ys = [p[1] for p in contornos[0]]
    return min(xs) - medio, min(ys) - medio, max(xs) + medio, max(ys) + medio


def se_solapan(a, b, hueco):
    return not (a[2] + hueco <= b[0] or b[2] + hueco <= a[0] or a[3] + hueco <= b[1] or b[3] + hueco <= a[1])


def buscar_sitio(ancho, alto, ocupados, separacion, margen):
    """Coloca un rectángulo lo más abajo y a la izquierda posible sin pisar los ya impresos
    (bottom-left). Devuelve la esquina (x, y) o None si no cabe en la cama."""
    xs = sorted({margen} | {r[2] + separacion for r in ocupados})
    ys = sorted({margen} | {r[3] + separacion for r in ocupados})
    for y in ys:
        for x in xs:
            r = (x, y, x + ancho, y + alto)
            if r[2] > X_MAX - margen or r[3] > Y_MAX - margen:
                continue
            if not any(se_solapan(r, o, separacion - 1e-6) for o in ocupados):
                return x, y
    return None


def leer_json(ruta, por_defecto):
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return por_defecto
    except (OSError, ValueError) as e:
        print(f"No he podido leer {ruta}: {e}")
        return por_defecto


def escribir_json(ruta, datos):
    temporal = ruta.with_suffix(".tmp")
    with open(temporal, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=2)
    os.replace(temporal, ruta)


# ---------------------------------------------------------------------------
# Lógica: conexión, preparación, cola de dominios e impresión
# ---------------------------------------------------------------------------
class Impresion:
    def __init__(self, demo=False):
        self.demo = demo
        self.ajustes = dict(AJUSTES_INICIALES)
        self._aplicar(leer_json(ARCHIVO_AJUSTES, {}))
        self.piezas = leer_json(ARCHIVO_CAMA, [])   # [{dominio, valores, caja, fecha}]
        self.cerrojo = threading.Lock()
        self.ordenes = queue.Queue()                # acciones de los botones
        self.pendientes = collections.deque()       # dominios que esperan a imprimirse
        self.impresora = None
        self.puerto = None
        self.conectando = False
        self.ocupado = None
        self.preparada = False                      # origen + malla hechos
        self.pausada = False
        self.cama_llena = False
        self.imprimiendo = None
        self.imprimiendo_pieza = None               # la pieza que se imprime ahora, con su sitio en la cama
        self.recogido = 0.0
        self.temps = {"boquilla": None, "boquilla_obj": 0, "cama": None, "cama_obj": 0}
        self.log = collections.deque(maxlen=400)
        self.log_id = 0
        self.ultima_consulta = 0.0
        threading.Thread(target=self._trabajador, daemon=True).start()

    # --- registro y estado -------------------------------------------------
    def registrar(self, texto, tipo="info"):
        with self.cerrojo:
            self.log_id += 1
            self.log.append({"id": self.log_id, "hora": time.strftime("%H:%M:%S"), "tipo": tipo, "texto": texto})

    def _al_leer_temperatura(self, t, t_obj, b, b_obj):
        with self.cerrojo:
            self.temps = {"boquilla": t, "boquilla_obj": t_obj, "cama": b, "cama_obj": b_obj}

    def estado(self, desde=0):
        with self.cerrojo:
            return {
                "conectado": self.impresora is not None, "conectando": self.conectando, "demo": self.demo,
                "puerto": self.puerto, "ocupado": self.ocupado, "preparada": self.preparada,
                "pausada": self.pausada, "cama_llena": self.cama_llena, "imprimiendo": self.imprimiendo,
                "pendientes": [p["dominio"] for p in self.pendientes],
                # Para la pestaña Impresión de la extensión: la cola con sus valores y la pieza en curso.
                "cola": [dict(p) for p in self.pendientes],
                "imprimiendo_pieza": self.imprimiendo_pieza,
                "piezas": self.piezas, "temps": dict(self.temps), "ajustes": dict(self.ajustes),
                "cama": [X_MAX, Y_MAX], "log": [l for l in self.log if l["id"] > desde],
            }

    def _aplicar(self, valores):
        for k, v in (valores or {}).items():
            if k in self.ajustes:
                base = AJUSTES_INICIALES[k]
                if k == "forma":
                    if v in FORMAS:
                        self.ajustes[k] = v
                    continue
                self.ajustes[k] = bool(v) if isinstance(base, bool) else int(v) if k in AJUSTES_ENTEROS else float(v)

    def cambiar_ajustes(self, nuevos):
        with self.cerrojo:
            antes = dict(self.ajustes)
            self._aplicar(nuevos)
            a = dict(self.ajustes)
            temps = dict(self.temps)
        escribir_json(ARCHIVO_AJUSTES, a)
        if not self.impresora:
            return
        if a["temp_boquilla"] != antes["temp_boquilla"] and temps["boquilla_obj"] > a["temp_espera"]:
            self.encolar("Cambiando temperatura", lambda: self.g(f"M104 S{a['temp_boquilla']:g}"))
        if a["temp_cama"] != antes["temp_cama"] and temps["cama_obj"] > 0:
            self.encolar("Cambiando temperatura", lambda: self.g(f"M140 S{a['temp_cama']:g}"))
        if self.cama_llena:
            self.cama_llena = False   # con otros ajustes quizá ya quepa

    # --- hilo que habla con la impresora ----------------------------------
    def _trabajador(self):
        while True:
            try:
                nombre, funcion = self.ordenes.get(timeout=0.5)
            except queue.Empty:
                if self._puede_imprimir():
                    with self.cerrojo:
                        trabajo = self.pendientes.popleft() if self.pendientes else None
                    if trabajo:
                        self._ejecutar(f"Imprimiendo {trabajo['dominio']}", lambda: self._imprimir(trabajo))
                        continue
                if self.impresora and time.time() - self.ultima_consulta > INTERVALO_TEMPERATURA:
                    self.ultima_consulta = time.time()
                    self._ejecutar(None, lambda: self.impresora.enviar("M105"))
                continue
            self._ejecutar(nombre, funcion)

    def _puede_imprimir(self):
        return bool(self.impresora and self.preparada and not self.pausada and not self.cama_llena and self.pendientes)

    def _ejecutar(self, nombre, funcion):
        with self.cerrojo:
            self.ocupado = nombre
        try:
            funcion()
        except RuntimeError as e:
            self.registrar(str(e), "error")
            self.registrar("Conexión cerrada. Si hiciste una parada de emergencia, apaga y enciende "
                           "la impresora antes de volver a conectar.", "aviso")
            self._desconectar()
        except Exception as e:
            self.registrar(f"Error de comunicación: {e}", "error")
            self._desconectar()
        finally:
            with self.cerrojo:
                self.ocupado = None
                self.imprimiendo = None
                self.imprimiendo_pieza = None

    def _desconectar(self):
        with self.cerrojo:
            imp, self.impresora = self.impresora, None
            self.preparada = False
        self._vaciar_ordenes()
        if imp:
            imp.cerrar()

    def _vaciar_ordenes(self):
        while True:
            try:
                self.ordenes.get_nowait()
            except queue.Empty:
                break

    def encolar(self, nombre, funcion):
        if not self.impresora:
            self.registrar("Primero conecta la impresora.", "aviso")
            return
        self.ordenes.put((nombre, funcion))

    def g(self, *ordenes):
        for o in ordenes:
            if o.split(";", 1)[0].strip():
                self.registrar(o, "gcode")
                self.impresora.enviar(o)

    # --- dominios que llegan de la extensión ------------------------------
    def nuevo_dominio(self, dominio, valores):
        dominio = str(dominio or "").strip()[:80]
        if not dominio or not isinstance(valores, list) or len(valores) != len(ORDEN_VERTICES):
            return False, "Datos no válidos"
        valores = [max(0, int(v or 0)) for v in valores]
        with self.cerrojo:
            if not self.ajustes["repetir"]:
                if any(p["dominio"] == dominio for p in self.piezas) or \
                        any(p["dominio"] == dominio for p in self.pendientes):
                    self.log_id += 1
                    self.log.append({"id": self.log_id, "hora": time.strftime("%H:%M:%S"), "tipo": "info",
                                     "texto": f"{dominio} ya está en la cama: no se repite."})
                    return True, "repetido"
            self.pendientes.append({"dominio": dominio, "valores": valores})
        texto = ", ".join(f"{c} {v}" for c, v in zip(ORDEN_VERTICES, valores) if v)
        self.registrar(f"Nuevo dominio: {dominio} ({texto or 'sin cookies'}).", "ok")
        if not self.preparada:
            self.registrar("Se imprimirá cuando la impresora esté conectada y preparada.", "aviso")
        return True, "en cola"

    def quitar_pendiente(self, indice):
        with self.cerrojo:
            if 0 <= indice < len(self.pendientes):
                quitado = self.pendientes[indice]
                del self.pendientes[indice]
                texto = f"{quitado['dominio']} quitado de la cola."
            else:
                return
        self.registrar(texto)

    # --- conexión y preparación -------------------------------------------
    def conectar(self, puerto):
        if self.impresora or self.conectando:
            return
        if not self.demo:
            try:
                import serial  # noqa: F401
            except ImportError:
                self.registrar("Falta pyserial. Instálalo con: pip install pyserial", "error")
                return
            if not puerto:
                puertos = buscar_puertos()
                if not puertos:
                    self.registrar("No encuentro la impresora: ¿está encendida y con el USB conectado?", "error")
                    return
                puerto = puertos[0]

        def tarea():
            with self.cerrojo:
                self.conectando = True
            self.registrar(f"Conectando a {puerto or 'demo'}…")
            try:
                clase = ImpresoraDemo if self.demo else ImpresoraUSB
                imp = clase(puerto, self.registrar, self._al_leer_temperatura)
                with self.cerrojo:
                    self.impresora, self.puerto = imp, puerto or "demo"
                self.recogido = 0.0
                self.g("G21", "G90", M83, "M84 S0 ; los motores no se apagan solos")
                self.registrar("Impresora conectada. Ahora pulsa «Preparar impresora».", "ok")
            except Exception as e:
                self.registrar(f"No se ha podido conectar: {e}", "error")
                with self.cerrojo:
                    self.impresora = None
            finally:
                with self.cerrojo:
                    self.conectando = False

        self.ordenes.put(("Conectando", tarea))

    def desconectar(self):
        self._vaciar_ordenes()
        self.ordenes.put(("Desconectando", lambda: (self._desconectar(), self.registrar("Desconectada."))))

    def emergencia(self):
        self._vaciar_ordenes()
        self.pausada = True
        if self.impresora:
            self.impresora.parada_de_emergencia()
        self.registrar("PARADA DE EMERGENCIA enviada. Después hay que apagar y encender la impresora. "
                       "Los dominios pendientes siguen en la cola.", "error")

    def accion(self, nombre, datos):
        if nombre == "pausar":
            self.pausada = bool(datos.get("pausada", True))
            self.registrar("Impresión en pausa: los dominios nuevos esperan en la cola." if self.pausada
                           else "Impresión reanudada.", "aviso" if self.pausada else "ok")
            return
        if nombre == "cama_vacia":
            with self.cerrojo:
                self.piezas = []
                self.cama_llena = False
            escribir_json(ARCHIVO_CAMA, self.piezas)
            self.registrar("Cama vacía: las siguientes piezas empiezan otra vez desde la esquina.", "ok")
            return
        if nombre == "quitar":
            self.quitar_pendiente(int(datos.get("indice", -1)))
            return
        if nombre == "vaciar_cola":
            with self.cerrojo:
                n = len(self.pendientes)
                self.pendientes.clear()
            self.registrar(f"Cola vaciada ({n} dominios).", "aviso")
            return
        if nombre == "ejemplo":
            import random
            self.nuevo_dominio(f"ejemplo{random.randint(1, 999)}.com", [random.randint(0, 12) for _ in ORDEN_VERTICES])
            return
        acciones = {
            "preparar": ("Preparando la impresora", self._preparar),
            "reposo": ("Reposo", lambda: (self._recoger(), self.g(f"M104 S{self.ajustes['temp_espera']:g}"))),
            "apagar": ("Apagando calentadores", lambda: (self._recoger(), self.g("M104 S0", "M140 S0"),
                                                         setattr(self, "pausada", True),
                                                         self.registrar("Calentadores apagados; impresión en pausa.", "aviso"))),
            "aparcar": ("Apartando el cabezal", self._aparcar),
        }
        if nombre in acciones:
            self.encolar(*acciones[nombre])
        else:
            self.registrar(f"Acción desconocida: {nombre}", "error")

    def _preparar(self):
        """Como el inicio de Prusa: cama caliente, boquilla templada, origen, malla y temperatura de impresión."""
        a = self.ajustes
        self.registrar("Preparando: calienta la cama, mide la cama con la sonda y calienta la boquilla. "
                       "Tarda unos minutos; no toques la impresora.")
        self.g(f"M140 S{a['temp_cama']:g}", f"M104 S{TEMP_SONDA}",
               f"M190 S{a['temp_cama']:g} ; espera a la cama",
               f"M109 R{TEMP_SONDA} ; boquilla a 170 °C para medir",
               "G28 ; origen", "G29 ; mide la cama",
               f"G1 Z{Z_SEGURA:g} F{F_Z}",
               f"M109 S{a['temp_boquilla']:g} ; espera a la temperatura de impresión")
        self.recogido = 0.0
        self.preparada = True
        self.pausada = False
        self._aparcar()
        self.registrar("Impresora preparada: cada dominio que visites se imprimirá.", "ok")

    def _aparcar(self):
        """Aparta el cabezal hacia atrás a la derecha para ver las piezas."""
        if not self.preparada:
            return
        self.g(f"G1 Z{Z_SEGURA + 10:g} F{F_Z}", f"G1 X{X_MAX - 5:g} Y{Y_MAX - 5:g} F{F_XY} ; aparta el cabezal")

    def _recoger(self):
        t = self.temps["boquilla"]
        mm = self.ajustes["retraccion"]
        if mm > 0 and not self.recogido and t is not None and t >= TEMP_MIN_EXTRUIR:
            self.g(M83, f"G1 E-{mm:.2f} F{F_RETRACCION} ; recoge para que no gotee")
            self.recogido = mm

    def _empujar(self):
        if self.recogido:
            self.g(M83, f"G1 E{self.recogido:.2f} F{F_RETRACCION} ; vuelve a empujar el filamento")
            self.recogido = 0.0

    # --- imprimir una pieza ------------------------------------------------
    def _imprimir(self, trabajo):
        a = dict(self.ajustes)
        contornos = contornos_hexagono(trabajo["valores"], a["escala"], max(1, a["perimetros"]), a["flujo"],
                                       a["forma"], a["radio_maximo"])
        x0, y0, x1, y1 = caja(contornos, a["flujo"])
        ocupados = [p["caja"] for p in self.piezas]
        sitio = buscar_sitio(x1 - x0, y1 - y0, ocupados, a["separacion"], a["margen"])
        if sitio is None:
            with self.cerrojo:
                self.pendientes.appendleft(trabajo)
                self.cama_llena = True
            self.registrar(f"La cama está llena: {trabajo['dominio']} espera. Retira las piezas y pulsa "
                           "«He vaciado la cama».", "error")
            self._aparcar()
            return
        cx, cy = sitio[0] - x0, sitio[1] - y0
        with self.cerrojo:
            self.imprimiendo = trabajo["dominio"]
            self.imprimiendo_pieza = {
                "dominio": trabajo["dominio"], "valores": trabajo["valores"],
                "caja": [round(v, 2) for v in (sitio[0], sitio[1], sitio[0] + x1 - x0, sitio[1] + y1 - y0)],
                "centro": [round(cx, 2), round(cy, 2)], "escala": a["escala"],
                "forma": a["forma"], "radio_maximo": a["radio_maximo"],
            }
        self.registrar(f"Imprimiendo {trabajo['dominio']} en X{cx:.0f} Y{cy:.0f}.")
        # Espera a la temperatura por si se dejó en reposo
        self.g(f"M109 S{a['temp_boquilla']:g} ; temperatura de impresión")
        self.impresora.enviar("M105")   # para saber la temperatura (recoger solo funciona en caliente)
        velocidad = a["velocidad_linea"] * 60
        segundos_capa = longitud_contornos(contornos) / max(a["velocidad_linea"], 0.1)
        for capa in range(max(1, a["capas"])):
            z = a["altura"] + capa * ALTO_CAPA
            flujo = a["flujo"] if capa == 0 else a["flujo_capas"]
            if capa == 1 and a["ventilador"]:
                self.g("M106 S255 ; ventilador de capa")
            if capa > 0 and segundos_capa < a["capa_minima"]:
                # Pieza pequeña: espera arriba a que la capa de abajo se enfríe un poco
                self._recoger()
                self.g(f"G1 Z{z + a['salto_z']:.2f} F{F_Z}",
                       f"G4 P{int((a['capa_minima'] - segundos_capa) * 1000)} ; deja enfriar la capa")
            for contorno in contornos:
                puntos = [(cx + px, cy + py) for px, py in contorno]
                self._recoger()
                self.g(f"G1 Z{z + a['salto_z']:.2f} F{F_Z} ; sube para moverse",
                       f"G1 X{puntos[0][0]:.2f} Y{puntos[0][1]:.2f} F{F_XY}",
                       f"G1 Z{z:.2f} F{F_Z}")
                self._empujar()
                ordenes = [M83]
                for i in range(1, len(puntos) + 1):
                    ax, ay = puntos[i - 1]
                    bx, by = puntos[i % len(puntos)]
                    e = mm_de_filamento(math.hypot(bx - ax, by - ay), flujo)
                    ordenes.append(f"G1 X{bx:.2f} Y{by:.2f} E{e:.4f} F{velocidad:g}")
                self.g(*ordenes)
        if a["ventilador"] and max(1, a["capas"]) > 1:
            self.g("M107 ; apaga el ventilador")
        self._recoger()
        self.g(f"G1 Z{a['altura'] + (max(1, a['capas']) - 1) * ALTO_CAPA + a['salto_z']:.2f} F{F_Z}")
        pieza = {"dominio": trabajo["dominio"], "valores": trabajo["valores"],
                 "caja": [round(v, 2) for v in (sitio[0], sitio[1], sitio[0] + x1 - x0, sitio[1] + y1 - y0)],
                 "centro": [round(cx, 2), round(cy, 2)], "escala": a["escala"],
                 "forma": a["forma"], "radio_maximo": a["radio_maximo"],
                 "fecha": time.strftime("%Y-%m-%d %H:%M")}
        with self.cerrojo:
            self.piezas.append(pieza)
        escribir_json(ARCHIVO_CAMA, self.piezas)
        self.registrar(f"{trabajo['dominio']} impreso.", "ok")
        if not self.pendientes:
            self._aparcar()


# ---------------------------------------------------------------------------
# Servidor web local (página de control y entrada de la extensión)
# ---------------------------------------------------------------------------
def crear_manejador(imp):
    class Manejador(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def _origen_permitido(self):
            # Solo la propia página y la extensión: una web cualquiera no puede mandar a imprimir.
            origen = self.headers.get("Origin")
            return origen is None or origen.startswith("chrome-extension://") or \
                origen == f"http://127.0.0.1:{self.server.server_address[1]}"

        def _json(self, datos, codigo=200):
            cuerpo = json.dumps(datos).encode()
            self.send_response(codigo)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(cuerpo)))
            origen = self.headers.get("Origin")
            if origen and origen.startswith("chrome-extension://"):
                self.send_header("Access-Control-Allow-Origin", origen)
            self.end_headers()
            self.wfile.write(cuerpo)

        def do_OPTIONS(self):
            if not self._origen_permitido():
                self.send_error(403)
                return
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", self.headers.get("Origin", "*"))
            self.send_header("Access-Control-Allow-Methods", "POST, GET")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.end_headers()

        def do_GET(self):
            if self.path == "/":
                cuerpo = PAGINA.encode()
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(cuerpo)))
                self.end_headers()
                self.wfile.write(cuerpo)
            elif self.path.startswith("/estado"):
                desde = int(self.path.split("desde=")[-1]) if "desde=" in self.path else 0
                self._json(imp.estado(desde))
            elif self.path == "/puertos":
                self._json({"puertos": buscar_puertos()})
            else:
                self.send_error(404)

        def do_POST(self):
            if not self._origen_permitido():
                self.send_error(403)
                return
            largo = int(self.headers.get("Content-Length", 0))
            try:
                datos = json.loads(self.rfile.read(largo) or b"{}")
            except ValueError:
                self._json({"ok": False, "error": "JSON no válido"}, 400)
                return
            if self.path == "/imprimir":
                ok, texto = imp.nuevo_dominio(datos.get("dominio"), datos.get("valores"))
                self._json({"ok": ok, "estado": texto}, 200 if ok else 400)
                return
            if self.path == "/conectar":
                imp.conectar(datos.get("puerto"))
            elif self.path == "/desconectar":
                imp.desconectar()
            elif self.path == "/emergencia":
                imp.emergencia()
            elif self.path == "/ajustes":
                imp.cambiar_ajustes(datos)
            elif self.path == "/accion":
                imp.accion(datos.get("accion", ""), datos)
            else:
                self.send_error(404)
                return
            self._json({"ok": True})

    return Manejador


PAGINA = r"""<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Impresión de hexágonos — Cairn</title>
<style>
/* Colores y letras de Cairn (los mismos que la extensión, extension/comun/estilos.css). */
:root {
  --fondo: #e6e7e2; --tarjeta: #f5f5f1; --texto: #20241f; --suave: #596057; --borde: #c8cbc3;
  --acento: #20241f; --acento-texto: #f5f5f1; --peligro: #b92f25; --aviso: #E69F00; --ok: #009E73;
  --boton: transparent; --consola: #e6e7e2; --cama: #f5f5f1; --rejilla: #c8cbc3; --pieza: #20241f; --pieza-nueva: #b92f25;
  --f-display: 'Barlow Condensed', 'Arial Narrow', sans-serif;
  --f-body: 'Barlow', system-ui, sans-serif;
  --f-mono: 'IBM Plex Mono', ui-monospace, Menlo, monospace;
}
@media (prefers-color-scheme: dark) {
  :root {
    --fondo: #151815; --tarjeta: #1e221e; --texto: #e7e9e4; --suave: #a3aa9f; --borde: #394039;
    --acento: #e7e9e4; --acento-texto: #1e221e; --peligro: #ff6d5e; --aviso: #f0b429; --ok: #2ec4a0;
    --boton: transparent; --consola: #151815; --cama: #1e221e; --rejilla: #394039; --pieza: #e7e9e4; --pieza-nueva: #ff6d5e;
  }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--fondo); color: var(--texto);
  font: 15px/1.4 var(--f-body); }
header { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; padding: 12px 20px;
  background: var(--tarjeta); border-bottom: 1px solid var(--borde); position: sticky; top: 0; z-index: 2; }
header h1 { font-family: var(--f-display); font-size: 22px; letter-spacing: .08em; text-transform: uppercase; margin: 0 12px 0 0; }
.estado { display: flex; align-items: center; gap: 6px; color: var(--suave); }
.punto { width: 10px; height: 10px; border-radius: 50%; background: transparent; border: 1px solid var(--texto); }
.punto.on { background: var(--ok); }
.temps { display: flex; gap: 18px; margin-left: auto; font-family: var(--f-mono); font-variant-numeric: tabular-nums; }
.temps b { font-size: 18px; }
main { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px; padding: 16px 20px; align-items: start; }
.columna { display: flex; flex-direction: column; gap: 16px; }
section { background: var(--tarjeta); border: 1px solid var(--borde); padding: 14px 16px; }
section h2 { font-family: var(--f-display); font-size: 16px; text-transform: uppercase; letter-spacing: .1em; color: var(--texto); margin: 0 0 12px; }
button { font: 600 14px var(--f-display); letter-spacing: .07em; text-transform: uppercase; border: 1px solid var(--texto);
  background: var(--boton); color: var(--texto); padding: 8px 12px; cursor: pointer; }
button:hover { background: color-mix(in srgb, var(--texto) 8%, transparent); }
:focus-visible { outline: 3px solid var(--peligro); outline-offset: 2px; }
button:disabled { opacity: .45; cursor: not-allowed; }
button.grande { font-size: 16px; font-weight: 600; padding: 14px; width: 100%; }
button.principal { background: var(--acento); color: var(--acento-texto); border-color: var(--acento); }
button.peligro { background: transparent; color: var(--peligro); border-color: var(--peligro); font-weight: 700; }
button.peligro:hover { background: var(--peligro); color: var(--tarjeta); }
.rejilla2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 10px; }
.aviso-grande { padding: 10px 12px; margin-bottom: 10px; font-family: var(--f-display); font-size: 18px; font-weight: 600; border-left: 4px solid currentColor; }
.aviso-grande.ok { background: color-mix(in srgb, var(--ok) 15%, transparent); color: var(--ok); }
.aviso-grande.aviso { background: color-mix(in srgb, var(--aviso) 15%, transparent); color: var(--aviso); }
.aviso-grande.error { background: color-mix(in srgb, var(--peligro) 15%, transparent); color: var(--peligro); }
.cola div { display: flex; justify-content: space-between; align-items: center; padding: 6px 0; border-top: 1px solid var(--borde); }
.cola button { padding: 2px 8px; font-size: 12px; }
canvas { width: 100%; aspect-ratio: 1; display: block; border: 1px solid var(--borde); }
.ajuste { display: grid; grid-template-columns: 1fr 80px; gap: 4px 10px; align-items: center; margin-bottom: 8px; }
.ajuste small { grid-column: 1 / -1; color: var(--suave); font-size: 12px; margin-top: -4px; }
input[type=number], select { font: 14px var(--f-mono); padding: 6px 8px; border: 1px solid var(--texto);
  background: var(--tarjeta); color: var(--texto); width: 100%; }
.consola { height: 240px; overflow-y: auto; background: var(--consola); border: 1px solid var(--borde);
  padding: 8px; font: 12px/1.45 var(--f-mono); }
.consola .gcode { color: var(--suave); }
.consola .aviso { color: var(--aviso); }
.consola .error { color: var(--peligro); font-weight: 600; }
.consola .ok { color: var(--ok); }
.ocupado { color: var(--aviso); font-weight: 600; }
.suave { color: var(--suave); font-size: 13px; }
@media (max-width: 600px) { header, main { padding-left: 16px; padding-right: 16px; } .temps { margin-left: 0; } }
</style>
</head>
<body>
<header>
  <h1>Impresión de hexágonos</h1>
  <div class="estado"><span class="punto" id="punto"></span><span id="txtEstado">Sin conectar</span></div>
  <select id="puerto" style="width:auto;max-width:240px"></select>
  <button id="btnConectar" class="principal">Conectar</button>
  <span id="ocupado" class="ocupado"></span>
  <div class="temps">
    <div>Boquilla <b id="tB">–</b> <span id="tBo"></span></div>
    <div>Cama <b id="tC">–</b> <span id="tCo"></span></div>
  </div>
  <button class="peligro" id="btnParar">PARAR</button>
</header>

<main>
  <div class="columna">
    <section>
      <h2>Impresora</h2>
      <div id="avisoEstado" class="aviso-grande aviso">Conecta la impresora.</div>
      <button class="grande principal" data-accion="preparar">Preparar impresora</button>
      <p class="suave">Calienta la cama, mide la cama con la sonda y calienta la boquilla. Hazlo una vez al empezar.</p>
      <div class="rejilla2">
        <button id="btnPausa">Pausar</button>
        <button data-accion="aparcar">Apartar cabezal</button>
        <button data-accion="reposo">Reposo (boquilla templada)</button>
        <button data-accion="apagar">Apagar calentadores</button>
      </div>
    </section>
    <section>
      <h2>Cola de dominios</h2>
      <div id="imprimiendo" class="suave"></div>
      <div id="cola" class="cola"></div>
      <div class="rejilla2" style="margin-top:10px">
        <button id="btnEjemplo">Añadir dominio de prueba</button>
        <button id="btnVaciarCola">Vaciar cola</button>
      </div>
    </section>
    <section>
      <h2>Registro</h2>
      <div class="consola" id="consola"></div>
    </section>
  </div>

  <section>
    <h2>Cama (vista desde arriba)</h2>
    <canvas id="lienzo" width="720" height="720"></canvas>
    <p class="suave" id="txtCama"></p>
    <button id="btnCamaVacia" style="width:100%">He vaciado la cama</button>
  </section>

  <section>
    <h2>Ajustes</h2>
    <div class="ajuste"><label for="forma">Forma de la pieza</label>
      <select id="forma"><option value="pantalla">Como en pantalla</option><option value="lineal">Lineal</option></select>
      <small>«Como en pantalla» es la de la extensión. «Lineal» sirve para terminar una serie empezada con ella.</small></div>
    <div id="ajustes"></div>
    <label><input type="checkbox" id="repetir"> Imprimir otra vez un dominio que ya está en la cama</label>
    <label><input type="checkbox" id="ventilador"> Ventilador de capa desde la 2.ª capa</label>
  </section>
</main>

<script>
const ORDEN = ["necesarias", "seguridad", "analitica", "marketing", "personalizacion", "desconocido"];
// Paleta Okabe-Ito de Cairn, la misma que la extensión
const COLORES = {necesarias: "#0072B2", seguridad: "#CC79A7", personalizacion: "#009E73",
                 analitica: "#E69F00", marketing: "#D55E00", desconocido: "#6b6f66"};
const AJUSTES = [
  ["radio_maximo", "Tamaño (forma como en pantalla)", "mm", 5, 40, 0.5, "Radio del vértice más largo (30 cookies o más). Con 22 mm, la pieza más grande mide 44 mm."],
  ["escala", "Tamaño (forma lineal)", "mm", 0.5, 5, 0.1, "Radio de cada vértice = (cookies, máx. 10) + 1, por esto."],
  ["separacion", "Separación entre piezas", "mm", 0, 20, 0.5, ""],
  ["perimetros", "Contornos por pieza", "", 1, 10, 1, "Líneas concéntricas de cada hexágono."],
  ["capas", "Capas", "", 1, 30, 1, "Cada capa sube 0,2 mm. Con 6, la pieza mide 1,15 mm de alto."],
  ["altura", "Altura de la primera capa (Z)", "mm", 0, 1, 0.01, ""],
  ["flujo", "Cantidad de plástico (1.ª capa)", "×", 0.5, 4, 0.1, ""],
  ["flujo_capas", "Cantidad de plástico (resto de capas)", "×", 0.5, 4, 0.1, "Menos que en la 1.ª, que va aplastada contra la cama."],
  ["capa_minima", "Tiempo mínimo por capa", "s", 0, 60, 1, "Las piezas pequeñas esperan arriba a que enfríe la capa."],
  ["velocidad_linea", "Velocidad al dibujar", "mm/s", 2, 60, 1, ""],
  ["retraccion", "Recoger filamento", "mm", 0, 8, 0.1, "Al acabar cada contorno, para que no gotee."],
  ["salto_z", "Subida al moverse", "mm", 0, 10, 0.5, ""],
  ["temp_boquilla", "Temperatura boquilla", "°C", 170, 250, 1, ""],
  ["temp_cama", "Temperatura cama", "°C", 0, 100, 1, ""],
  ["temp_espera", "Boquilla en reposo", "°C", 0, 180, 5, ""],
  ["margen", "Margen en el borde de la cama", "mm", 0, 30, 1, ""],
];
let desde = 0, estado = null, temporizador = null, pendientes = {};
const $ = id => document.getElementById(id);
const post = (ruta, datos) => fetch(ruta, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(datos || {})});
async function enviarPendientes() {
  clearTimeout(temporizador);
  if (Object.keys(pendientes).length) { const p = pendientes; pendientes = {}; await post("/ajustes", p); }
}
async function accion(nombre, extra) { await enviarPendientes(); post("/accion", Object.assign({accion: nombre}, extra || {})); }

function crearAjustes(valores) {
  for (const [k, texto, unidad, min, max, paso, ayuda] of AJUSTES) {
    const d = document.createElement("div");
    d.className = "ajuste";
    d.innerHTML = `<label for="n_${k}">${texto}${unidad ? " (" + unidad + ")" : ""}</label>
      <input type="number" id="n_${k}" min="${min}" max="${max}" step="${paso}">${ayuda ? `<small>${ayuda}</small>` : ""}`;
    $("ajustes").appendChild(d);
    const n = $("n_" + k);
    n.value = valores[k];
    n.addEventListener("input", () => { if (n.value === "") return; pendientes[k] = parseFloat(n.value);
      clearTimeout(temporizador); temporizador = setTimeout(enviarPendientes, 400); });
  }
  $("forma").value = valores.forma || "pantalla";
  $("repetir").checked = valores.repetir;
  $("ventilador").checked = valores.ventilador;
}

// Forma de cada pieza, como radios_pieza() en Python. Las piezas sin «forma» se imprimieron con la lineal.
function hexagono(p) {
  const maximo = 0.22 + 0.11 * Math.sqrt(30);
  return p.valores.map((v, i) => {
    const r = p.forma === "pantalla"
      ? (p.radio_maximo || 22) * (0.22 + 0.11 * Math.sqrt(Math.min(Math.max(v, 0), 30))) / maximo
      : (Math.min(Math.max(Math.floor(v), 0), 10) + 1) * p.escala;
    const a = 2 * Math.PI * i / 6;
    return [r * Math.cos(a), r * Math.sin(a)];
  });
}

function dibujarCama(e) {
  const c = $("lienzo"), ctx = c.getContext("2d"), W = c.width, [mx, my] = e.cama, s = W / mx;
  const css = getComputedStyle(document.documentElement);
  ctx.fillStyle = css.getPropertyValue("--cama"); ctx.fillRect(0, 0, W, W);
  ctx.strokeStyle = css.getPropertyValue("--rejilla"); ctx.lineWidth = 1;
  for (let v = 20; v < mx; v += 20) { ctx.beginPath(); ctx.moveTo(v * s, 0); ctx.lineTo(v * s, W); ctx.moveTo(0, v * s); ctx.lineTo(W, v * s); ctx.stroke(); }
  e.piezas.forEach((p, idx) => {
    const pts = hexagono(p);
    const ultima = idx === e.piezas.length - 1;
    ctx.beginPath();
    pts.forEach(([x, y], i) => { const X = (p.centro[0] + x) * s, Y = W - (p.centro[1] + y) * s; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
    ctx.closePath();
    ctx.lineWidth = Math.max(2, 0.8 * s); ctx.strokeStyle = css.getPropertyValue(ultima ? "--pieza-nueva" : "--pieza"); ctx.stroke();
    pts.forEach(([x, y], i) => { if (!p.valores[i]) return; ctx.fillStyle = COLORES[ORDEN[i]];
      ctx.beginPath(); ctx.arc((p.centro[0] + x) * s, W - (p.centro[1] + y) * s, 4, 0, 7); ctx.fill(); });
    ctx.fillStyle = css.getPropertyValue("--texto"); ctx.font = "12px 'IBM Plex Mono', monospace"; ctx.textAlign = "center";
    ctx.fillText(p.dominio.length > 16 ? p.dominio.slice(0, 15) + "…" : p.dominio, p.centro[0] * s, W - p.centro[1] * s + 4);
  });
  ctx.fillStyle = css.getPropertyValue("--suave"); ctx.font = "12px 'IBM Plex Mono', monospace"; ctx.textAlign = "left";
  ctx.fillText("delante", 8, W - 8);
  const usado = e.piezas.reduce((t, p) => t + (p.caja[2] - p.caja[0]) * (p.caja[3] - p.caja[1]), 0);
  $("txtCama").textContent = `${e.piezas.length} pieza${e.piezas.length === 1 ? "" : "s"} en la cama · ` +
    `${Math.round(100 * usado / (mx * my))} % de la superficie ocupada. Cuando retires las piezas, pulsa el botón.`;
}

function pintar(e) {
  const t = e.temps;
  $("punto").classList.toggle("on", e.conectado);
  $("txtEstado").textContent = e.conectado ? `Conectada (${e.puerto})` : (e.conectando ? "Conectando…" : "Sin conectar");
  $("btnConectar").textContent = e.conectado ? "Desconectar" : "Conectar";
  $("tB").textContent = t.boquilla == null ? "–" : t.boquilla.toFixed(0) + " °C";
  $("tBo").textContent = t.boquilla_obj ? "→ " + t.boquilla_obj.toFixed(0) : "";
  $("tC").textContent = t.cama == null ? "–" : t.cama.toFixed(0) + " °C";
  $("tCo").textContent = t.cama_obj ? "→ " + t.cama_obj.toFixed(0) : "";
  $("ocupado").textContent = e.ocupado ? e.ocupado + "…" : "";
  const [txt, clase] = !e.conectado ? ["Conecta la impresora.", "aviso"]
    : e.cama_llena ? ["La cama está llena: retira las piezas y pulsa «He vaciado la cama».", "error"]
    : !e.preparada ? ["Pulsa «Preparar impresora» antes de imprimir.", "aviso"]
    : e.pausada ? ["En pausa: los dominios esperan en la cola.", "aviso"]
    : ["Lista: cada dominio que visites se imprimirá.", "ok"];
  $("avisoEstado").textContent = txt; $("avisoEstado").className = "aviso-grande " + clase;
  $("btnPausa").textContent = e.pausada ? "Reanudar" : "Pausar";
  document.querySelectorAll("[data-accion]").forEach(b => b.disabled = !e.conectado);
  $("imprimiendo").textContent = e.imprimiendo ? "Imprimiendo ahora: " + e.imprimiendo : (e.pendientes.length ? "" : "No hay dominios esperando.");
  $("cola").innerHTML = "";
  e.pendientes.forEach((d, i) => { const f = document.createElement("div"); f.innerHTML = `<span></span><button>Quitar</button>`;
    f.querySelector("span").textContent = d; f.querySelector("button").onclick = () => accion("quitar", {indice: i}); $("cola").appendChild(f); });
  dibujarCama(e);
  const c = $("consola"), abajo = c.scrollTop + c.clientHeight >= c.scrollHeight - 10;
  for (const l of e.log) { const p = document.createElement("div"); p.className = l.tipo; p.textContent = `${l.hora}  ${l.texto}`; c.appendChild(p); desde = l.id; }
  while (c.children.length > 400) c.removeChild(c.firstChild);
  if (abajo) c.scrollTop = c.scrollHeight;
}

async function refrescar() {
  try {
    const e = await (await fetch("/estado?desde=" + desde)).json();
    if (!estado) crearAjustes(e.ajustes);
    estado = e; pintar(e);
  } catch (err) { $("txtEstado").textContent = "El programa se ha cerrado (Terminal)"; $("punto").classList.remove("on"); }
}
async function cargarPuertos() {
  const {puertos} = await (await fetch("/puertos")).json();
  $("puerto").innerHTML = puertos.length ? puertos.map(p => `<option>${p}</option>`).join("") : `<option value="">(no veo la impresora; conéctala y recarga)</option>`;
}
$("btnConectar").onclick = () => estado && estado.conectado ? post("/desconectar") : post("/conectar", {puerto: $("puerto").value || null});
$("btnParar").onclick = () => post("/emergencia");
$("btnPausa").onclick = () => accion("pausar", {pausada: !(estado && estado.pausada)});
$("btnEjemplo").onclick = () => accion("ejemplo");
$("btnVaciarCola").onclick = () => accion("vaciar_cola");
$("btnCamaVacia").onclick = () => { if (confirm("¿Has retirado todas las piezas de la cama?")) accion("cama_vacia"); };
$("repetir").onchange = e => post("/ajustes", {repetir: e.target.checked});
$("forma").onchange = e => post("/ajustes", {forma: e.target.value});
$("ventilador").onchange = e => post("/ajustes", {ventilador: e.target.checked});
document.querySelectorAll("[data-accion]").forEach(b => b.onclick = () => accion(b.dataset.accion));
cargarPuertos(); refrescar(); setInterval(refrescar, 800);
</script>
</body>
</html>
"""


def main():
    ap = argparse.ArgumentParser(description="Imprime en la Prusa MINI el hexágono de cada dominio que registra la extensión")
    ap.add_argument("--demo", action="store_true", help="usa una impresora de mentira")
    ap.add_argument("--puerto-web", type=int, default=PUERTO_WEB, help=f"puerto local (por defecto {PUERTO_WEB}; "
                    "si lo cambias, cámbialo también en background.js)")
    ap.add_argument("--no-abrir", action="store_true", help="no abre el navegador")
    ap.add_argument("--forma", choices=FORMAS,
                    help="forma de las piezas: pantalla (como en la extensión, por defecto) o lineal; se guarda en los ajustes")
    args = ap.parse_args()

    imp = Impresion(demo=args.demo)
    if args.forma:
        imp.cambiar_ajustes({"forma": args.forma})
    print(f"Forma de las piezas: {imp.ajustes['forma']}.")
    servidor = ThreadingHTTPServer(("127.0.0.1", args.puerto_web), crear_manejador(imp))
    url = f"http://127.0.0.1:{args.puerto_web}/"
    print(f"Página de control en {url}  (Ctrl+C para cerrar)")
    if not args.no_abrir:
        webbrowser.open(url)
    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        print("\nCerrando…")
        if imp.impresora:
            try:
                imp.impresora.enviar("M104 S0")
                imp.impresora.enviar("M140 S0")
                print("Calentadores apagados.")
            except Exception:
                pass
            imp.impresora.cerrar()


if __name__ == "__main__":
    main()
