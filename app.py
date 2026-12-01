import json, math, random, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BASE = Path(__file__).parent
LOCK = threading.Lock()
DT = 30.0
PRECIO_KWH = 0.75
COP = 3.0

HAB = {
    "sala":       dict(nombre="Sala",       vol=55, C=420e3, Gext=34, vent=2.5, sol=12, sp0=21.0),
    "cocina":     dict(nombre="Cocina",     vol=30, C=260e3, Gext=28, vent=1.5, sol=9,  sp0=20.0),
    "dormitorio": dict(nombre="Dormitorio", vol=38, C=330e3, Gext=30, vent=2.0, sol=16, sp0=19.5),
    "bano":       dict(nombre="Baño",       vol=15, C=150e3, Gext=20, vent=0.6, sol=14, sp0=22.0),
}
PUERTAS = {
    "sala-cocina":      ("sala", "cocina", True),
    "sala-dormitorio":  ("sala", "dormitorio", False),
    "cocina-bano":      ("cocina", "bano", False),
    "dormitorio-bano":  ("dormitorio", "bano", False),
}
G_PARED, G_PUERTA_CERRADA, G_PUERTA_ABIERTA, G_VENTANA_ABIERTA = 8.0, 6.0, 85.0, 60.0
P_CALOR, P_FRIO = 1800.0, 1400.0
NOMBRES_HAB = {k: v["nombre"] for k, v in HAB.items()}
NOMBRES_MODO = {"auto": "Automático", "manual": "A mano", "apagado": "Apagado"}

def fmt_temp(v):
    return f"{v:.1f}".replace(".", ",")

def nombre_puerta(pid):
    a, b = pid.split("-")
    return f"{NOMBRES_HAB.get(a, a)} y {NOMBRES_HAB.get(b, b)}"

RUTINA = {
    "Ana":  [(0, 7, "dormitorio"), (7, 8, "cocina"), (8, 9, "bano"), (9, 17, "fuera"), (17, 19, "sala"),
            (19, 20, "cocina"), (20, 23, "sala"), (23, 24, "dormitorio")],
    "Luis": [(0, 7.5, "dormitorio"), (7.5, 8, "bano"), (8, 8.5, "cocina"), (8.5, 18, "fuera"), (18, 19.5, "sala"),
            (19.5, 20, "cocina"), (20, 22.5, "sala"), (22.5, 24, "dormitorio")],
}

def ideal_usuario(hab, h):
    if hab == "dormitorio": return 18.5 if (h >= 22 or h < 7) else 20.5
    if hab == "sala": return 22.5 if 17 <= h < 23 else 21.0
    if hab == "bano": return 24.0 if 7 <= h < 9 else 21.0
    return 20.0


class Modelo:
    def __init__(self, sp0):
        self.pref = [sp0] * 24
        self.conf = [0.0] * 24
        self.presencia = [0.0] * 24
        self.kext = 0.0
        self.lr = 0.5

    def objetivo(self, h, t_ext):
        v = self.pref[int(h) % 24] + self.kext * (t_ext - 15)
        return max(16.0, min(28.0, v))

    def entrenar(self, h, valor, t_ext):
        h = int(h) % 24
        for dh, w in ((0, 1.0), (-1, .5), (1, .5)):
            i = (h + dh) % 24
            self.pref[i] += self.lr * w * (valor - self.pref[i])
            self.conf[i] = min(1.0, self.conf[i] + .3 * w)
        self.kext = max(-.1, min(.1, self.kext + 0.003 * (t_ext - 15) * (self.pref[h] - valor) * -1))

    def observar_presencia(self, h, ocupada, dt):
        i = int(h) % 24
        self.presencia[i] += min(1.0, dt / 3600 * 0.6) * ((1.0 if ocupada else 0.0) - self.presencia[i])

    def esperada(self, h):
        return max(self.presencia[int(h) % 24], self.presencia[(int(h) + 1) % 24])


class Casa:
    def __init__(self):
        self.t = 7 * 3600.0
        self.velocidad = 20
        self.T = {k: 18.0 for k in HAB}
        self.co2 = {k: 480.0 for k in HAB}
        self.ventana = {k: False for k in HAB}
        self.puerta = {k: v[2] for k, v in PUERTAS.items()}
        self.modelos = {k: Modelo(v["sp0"]) for k, v in HAB.items()}
        self.sp = {k: v["sp0"] for k, v in HAB.items()}
        self.manual_sp = dict(self.sp)
        self.p_hvac = {k: 0.0 for k in HAB}
        self.banda = {k: "confort" for k in HAB}
        self.persona = {n: "dormitorio" for n in RUTINA}
        self.rutina = True
        self.modo = "auto"
        self.virtual = False
        self.t_ext_off = 0.0
        self.nubes = 0.2
        self.t_ext = 15.0
        self.irr = 0.0
        self.aparatos = {"estufa": dict(on=False, manual=False), "tv": dict(on=False, manual=False)}
        self.kwh = 0.0
        self.p_total = 0.0
        self.hist = {k: [] for k in HAB}
        self.hist_t = []
        self.ult_hist = -1e9
        self.ult_hora_virtual = -1
        self.alertas = set()
        self.log = []
        self._log("La casa despierta. Poco a poco irá conociendo los horarios de Ana y Luis.")

    def hora(self): return (self.t / 3600) % 24
    def dia(self): return int(self.t // 86400) + 1
    def hhmm(self):
        h = self.hora(); return f"{int(h):02d}:{int((h % 1) * 60):02d}"
    def _log(self, msg):
        self.log.insert(0, f"D{self.dia()} {self.hhmm()}  {msg}"); del self.log[14:]
    def ocupantes(self, hab): return [n for n, r in self.persona.items() if r == hab]

    def clima(self):
        h = self.hora()
        self.t_ext = 15 + 5.5 * math.sin((h - 9) / 24 * 2 * math.pi) + self.t_ext_off
        base = max(0.0, math.sin(math.pi * (h - 6) / 12)) * 750
        self.irr = base * (1 - 0.8 * self.nubes)

    def rutina_paso(self):
        h = self.hora()
        for n, plan in RUTINA.items():
            for a, b, r in plan:
                if a <= h < b:
                    if self.persona[n] != r:
                        antes = self.persona[n]; self.persona[n] = r
                        if r == "fuera": self._log(f"{n} salió de casa")
                        elif antes == "fuera": self._log(f"{n} llegó a casa")
                    break
        coc = any(h2 for h2 in [7 <= h < 8.5 or 19 <= h < 20]) and bool(self.ocupantes("cocina"))
        tv = h >= 20 and bool(self.ocupantes("sala"))
        for k, v in (("estufa", coc), ("tv", tv)):
            if not self.aparatos[k]["manual"]:
                self.aparatos[k]["on"] = v

    def decidir(self, k):
        h = self.hora(); m = self.modelos[k]; ocup = bool(self.ocupantes(k))
        if self.modo == "apagado":
            self.banda[k] = "apagado"; return None
        if self.modo == "manual":
            sp = self.manual_sp[k]; self.sp[k] = sp; self.banda[k] = "manual"
            return sp - 0.5, sp + 0.5
        sp = m.objetivo(h, self.t_ext); self.sp[k] = sp
        if ocup or m.esperada(h) > 0.3:
            self.banda[k] = "confort" if ocup else "anticipación"
            return sp - 0.5, sp + 0.5
        self.banda[k] = "ahorro"
        return sp - 3.5, sp + 3.5

    def paso(self, guardar):
        self.clima(); h = self.hora()
        if self.rutina: self.rutina_paso()
        Q = {}
        for k, c in HAB.items():
            T = self.T[k]; q = c["Gext"] * (self.t_ext - T)
            if self.ventana[k]: q += G_VENTANA_ABIERTA * (self.t_ext - T)
            q += c["vent"] * 0.5 * self.irr * math.exp(-((h - c["sol"]) / 3.2) ** 2)
            q += 85 * len(self.ocupantes(k))
            if k == "cocina" and self.aparatos["estufa"]["on"]: q += 900
            if k == "sala" and self.aparatos["tv"]["on"]: q += 180
            Q[k] = q
        for pid, (a, b, _) in PUERTAS.items():
            g = G_PARED + (G_PUERTA_ABIERTA if self.puerta[pid] else G_PUERTA_CERRADA)
            f = g * (self.T[b] - self.T[a]); Q[a] += f; Q[b] -= f
        p_tot = 0.0
        for k in HAB:
            banda = self.decidir(k); P = 0.0
            if banda and not self.ventana[k]:
                lo, hi = banda; T = self.T[k]
                if T < lo: P = min(P_CALOR, (lo - T) * 1800)
                elif T > hi: P = -min(P_FRIO, (T - hi) * 1800)
            elif banda and self.ventana[k] and self.banda[k] != "apagado":
                self.banda[k] = "pausa: ventana abierta"
            self.p_hvac[k] = P; Q[k] += P; p_tot += abs(P) / COP
        self.p_total = p_tot; self.kwh += p_tot * DT / 3.6e6
        for k, c in HAB.items():
            self.T[k] += Q[k] * DT / c["C"]
        dco = {}
        for k, c in HAB.items():
            ach = 0.5 / 3600 + (5.0 / 3600 if self.ventana[k] else 0.0)
            dco[k] = len(self.ocupantes(k)) * 0.1 * 55 / c["vol"] - ach * (self.co2[k] - 420)
        for pid, (a, b, _) in PUERTAS.items():
            kk = 1.2e-3 if self.puerta[pid] else 1e-4
            f = kk * (self.co2[b] - self.co2[a]); dco[a] += f; dco[b] -= f
        for k in HAB: self.co2[k] = max(420.0, self.co2[k] + dco[k] * DT)
        for k in HAB: self.modelos[k].observar_presencia(h, bool(self.ocupantes(k)), DT)
        if self.virtual: self.usuario_virtual()
        self.alertar()
        self.t += DT
        if guardar and self.t - self.ult_hist >= 600:
            self.ult_hist = self.t; self.hist_t.append(round(self.t / 3600, 3))
            for k in HAB: self.hist[k].append((round(self.T[k], 2), round(self.sp[k], 2), round(self.t_ext, 2)))
            if len(self.hist_t) > 288:
                del self.hist_t[0]
                for k in HAB: del self.hist[k][0]

    def usuario_virtual(self):
        hh = int(self.hora())
        if hh == self.ult_hora_virtual: return
        self.ult_hora_virtual = hh
        for k in HAB:
            if not self.ocupantes(k): continue
            ideal = ideal_usuario(k, self.hora()); actual = self.modelos[k].objetivo(self.hora(), self.t_ext)
            if abs(ideal - actual) > 0.4:
                for _ in range(2): self.modelos[k].entrenar(self.hora(), ideal, self.t_ext)
                self._log(f"Hemos dejado {NOMBRES_HAB[k]} a {fmt_temp(ideal)} °C. Queda anotado.")

    def alertar(self):
        casa_vacia = all(r == "fuera" for r in self.persona.values())
        for k in HAB:
            clave = ("vent", k)
            if self.ventana[k] and casa_vacia and abs(self.t_ext - 21) > 4:
                if clave not in self.alertas:
                    self.alertas.add(clave); self._log(f"La ventana de {NOMBRES_HAB[k]} se quedó abierta con la casa vacía. Se está perdiendo temperatura.")
            else: self.alertas.discard(clave)
            clave = ("co2", k)
            if self.co2[k] > 1200:
                if clave not in self.alertas:
                    self.alertas.add(clave); self._log(f"El aire en {NOMBRES_HAB[k]} está cargado ({int(self.co2[k])} ppm). Mejor abrir una ventana.")
            elif self.co2[k] < 900: self.alertas.discard(clave)

    def estado(self):
        hab = {}
        for k, c in HAB.items():
            hab[k] = dict(nombre=c["nombre"], T=round(self.T[k], 1), sp=round(self.sp[k], 1), P=round(self.p_hvac[k]),
                        co2=int(self.co2[k]), ventana=self.ventana[k], banda=self.banda[k],
                        gente=self.ocupantes(k), pref=[round(x, 1) for x in self.modelos[k].pref],
                        conf=[round(x, 2) for x in self.modelos[k].conf],
                        pres=[round(x, 2) for x in self.modelos[k].presencia],
                        hist=self.hist[k][-144:])
        entrenado = round(sum(sum(m.conf) for m in self.modelos.values()) / (24 * len(HAB)) * 100)
        return dict(hora=self.hhmm(), dia=self.dia(), h=round(self.hora(), 2), t_ext=round(self.t_ext, 1), irr=round(self.irr),
                    nubes=self.nubes, t_ext_off=self.t_ext_off, hab=hab, puertas=self.puerta, personas=self.persona,
                    rutina=self.rutina, modo=self.modo, virtual=self.virtual, velocidad=self.velocidad,
                    aparatos=self.aparatos, kwh=round(self.kwh, 2), costo=round(self.kwh * PRECIO_KWH, 2),
                    p_total=round(self.p_total), entrenado=entrenado, hist_t=self.hist_t[-144:], log=self.log)


CASA = Casa()

def bucle():
    while True:
        time.sleep(0.1)
        with LOCK:
            n = max(0, round(CASA.velocidad * 60 * 0.1 / DT))
            for i in range(n): CASA.paso(guardar=(i == n - 1))


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def _send(self, data, ctype, code=200):
        self.send_response(code); self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data))); self.end_headers(); self.wfile.write(data)
    def _json(self, o, code=200): self._send(json.dumps(o).encode(), "application/json", code)

    def do_GET(self):
        if self.path in ("/", "/index.html"): self._send((BASE / "index.html").read_bytes(), "text/html; charset=utf-8")
        elif self.path.startswith("/static/"):
            f = (BASE / self.path.split("?")[0].lstrip("/")).resolve()
            tipos = {".css": "text/css", ".js": "application/javascript", ".txt": "text/plain"}
            if (BASE / "static").resolve() in f.parents and f.is_file() and f.suffix in tipos:
                self._send(f.read_bytes(), tipos[f.suffix] + "; charset=utf-8")
            else: self._json({"error": "no encontrado"}, 404)
        elif self.path == "/api/estado":
            with LOCK: self._json(CASA.estado())
        else: self._json({"error": "no encontrado"}, 404)

    def do_POST(self):
        global CASA
        try: b = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
        except json.JSONDecodeError: return self._json({"error": "JSON inválido"}, 400)
        r = self.path
        with LOCK:
            c = CASA
            try:
                if r == "/api/ajuste":
                    k = b["room"]; t = max(16.0, min(28.0, float(b["temp"])))
                    if c.modo == "manual": c.manual_sp[k] = t
                    else:
                        c.modelos[k].entrenar(c.hora(), t, c.t_ext); c.sp[k] = t
                        c._log(f"Has dejado {NOMBRES_HAB[k]} a {fmt_temp(t)} °C. Queda anotado.")
                elif r == "/api/ventana": c.ventana[b["room"]] = bool(b["abierta"]); c._log(f"Ventana de {NOMBRES_HAB[b['room']]} {'abierta' if b['abierta'] else 'cerrada'}")
                elif r == "/api/puerta": c.puerta[b["id"]] = bool(b["abierta"]); c._log(f"Puerta entre {nombre_puerta(b['id'])} {'abierta' if b['abierta'] else 'cerrada'}")
                elif r == "/api/persona":
                    if b["room"] in HAB or b["room"] == "fuera": c.persona[b["nombre"]] = b["room"]; c.rutina = False
                elif r == "/api/rutina":
                    c.rutina = bool(b["on"])
                    if c.rutina:
                        for a in c.aparatos.values(): a["manual"] = False
                elif r == "/api/aparato": c.aparatos[b["id"]] = dict(on=bool(b["on"]), manual=True)
                elif r == "/api/modo" and b["modo"] in ("auto", "manual", "apagado"):
                    c.modo = b["modo"]; c.manual_sp = dict(c.sp); c._log(f"Modo: {NOMBRES_MODO[c.modo]}")
                elif r == "/api/clima":
                    c.t_ext_off = max(-12.0, min(12.0, float(b.get("off", c.t_ext_off)))); c.nubes = max(0.0, min(1.0, float(b.get("nubes", c.nubes))))
                elif r == "/api/velocidad": c.velocidad = max(0, min(240, int(b["v"])))
                elif r == "/api/virtual": c.virtual = bool(b["on"]); c._log("Correcciones " + ("activadas" if c.virtual else "desactivadas"))
                elif r == "/api/reiniciar": v = c.velocidad; CASA = Casa(); CASA.velocidad = v
                else: return self._json({"error": "no encontrado"}, 404)
            except (KeyError, ValueError, TypeError) as e:
                return self._json({"error": f"petición inválida: {e}"}, 400)
            self._json(CASA.estado())


if __name__ == "__main__":
    threading.Thread(target=bucle, daemon=True).start()
    srv = ThreadingHTTPServer(("0.0.0.0", 8000), Handler)
    try: srv.serve_forever()
    except KeyboardInterrupt: pass
