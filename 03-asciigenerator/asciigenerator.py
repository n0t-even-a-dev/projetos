import ctypes
import os
import subprocess
import sys
import time
import tkinter as tk
from tkinter import filedialog
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

TAMANHO_FONTE = 8
TAMANHO_FONTE_CAMERA = 12

SUB_X, SUB_Y = 4, 8
PESO_FORMA = 0.3
PESO_COR = 0.35
CONTRASTE_LOCAL = 0.55
CONTRASTE_FINO = 0.3
BRILHO_MINIMO = 0.34
PRETO = 0.03

VOLTAR = "Pressione Enter para voltar ao menu ou Ctrl+C para fechar o programa..."
WINDOWS = os.name == "nt"
JANELA, NO_CMD = 0, False
if WINDOWS:
    kernel32, user32 = ctypes.windll.kernel32, ctypes.windll.user32
    JANELA = kernel32.GetConsoleWindow()
    classe = ctypes.create_unicode_buffer(64)
    user32.GetClassNameW(JANELA, classe, 64)
    NO_CMD = os.environ.get("ASCIIGENERATOR_NO_CMD") == "1" or bool(
        user32.IsWindowVisible(JANELA) and classe.value == "ConsoleWindowClass"
    )

for nome in ("consola.ttf", "DejaVuSansMono.ttf", "LiberationMono-Regular.ttf", "Menlo.ttc", "cour.ttf"):
    try:
        fonte = ImageFont.truetype(nome, 55)
        break
    except OSError:
        fonte = ImageFont.load_default(55)
LETRAS = np.array([chr(codigo) for codigo in range(32, 127)])
DESENHOS = []
for letra in LETRAS:
    quadro = Image.new("L", (32, 64))
    posicao = ((32 - fonte.getlength(letra)) / 2, (64 - sum(fonte.getmetrics())) / 2)
    ImageDraw.Draw(quadro).text(posicao, letra, fill=255, font=fonte)
    DESENHOS.append(np.asarray(quadro.resize((SUB_X, SUB_Y), Image.BOX), np.float32).ravel() / 255)
DESENHOS = np.array(DESENHOS)

class Fonte(ctypes.Structure):
    _fields_ = [("dados", ctypes.c_uint32 * 5), ("nome", ctypes.c_wchar * 32)]

def limpar_tela():
    os.system("cls" if WINDOWS else "clear")

def trocar_fonte(nova):
    if not (NO_CMD and nova):
        return None
    limpar_tela()
    saida, antiga = ctypes.c_void_p(kernel32.GetStdHandle(-11)), Fonte((84,))
    if not (kernel32.GetCurrentConsoleFontEx(saida, False, ctypes.byref(antiga))
            and kernel32.SetCurrentConsoleFontEx(saida, False, ctypes.byref(nova))):
        return None
    user32.ShowWindow(JANELA, 9)
    user32.ShowWindow(JANELA, 3)
    tamanho = None
    while tamanho != (tamanho := os.get_terminal_size()):
        time.sleep(0.05)
    return antiga

def preparar(img, colunas, linhas, proporcao, peso_cor):
    img = ImageOps.exif_transpose(img)
    if "A" in img.getbands() or "transparency" in img.info:
        img = img.convert("RGBA")
        alfa = np.asarray(img.getchannel("A"), np.float32)
        brilho = np.asarray(img.convert("RGB").convert("L"), np.float32)
        medio = (brilho * alfa).sum() / max(alfa.sum(), 1)
        img = Image.alpha_composite(Image.new("RGBA", img.size, "black" if medio >= 45 else "white"), img)

    escala = min(colunas / (img.width * proporcao), linhas / img.height)
    largura = max(1, min(colunas, round(img.width * proporcao * escala))) * SUB_X
    altura = max(1, min(linhas, round(img.height * escala))) * SUB_Y
    filtro = Image.LANCZOS if img.width > largura else Image.BICUBIC
    cores = np.asarray(img.convert("RGB").resize((largura, altura), filtro), np.float32) / 255

    a = cores @ np.array([0.299, 0.587, 0.114], np.float32)
    if peso_cor:
        azul, vermelho = (cores[..., 2] - a) * 0.564, (cores[..., 0] - a) * 0.713
        azul, vermelho = azul - azul.mean(), vermelho - vermelho.mean()
        amostra = np.stack([c.ravel()[::7] for c in (a - a.mean(), azul, vermelho)])
        variacao = amostra @ amostra.T / amostra.shape[1]
        direcao = np.linalg.eigh(variacao[1:, 1:])[1][:, 1]
        sentido = direcao @ variacao[0, 1:]
        if (sentido if abs(sentido) >= 1e-7 else direcao[1]) < 0:
            direcao = -direcao
        a = np.clip(a + 2 * peso_cor * (direcao[0] * azul + direcao[1] * vermelho), 0, 1)

    escuro, claro = np.percentile(a[::2, ::2], (1, 99)).tolist()
    if claro - escuro < 0.04:
        escuro, claro = a.min(), a.max()
    if claro - escuro < 0.012:
        return a
    a = np.clip((a - escuro) / max(claro - escuro, 0.08), 0, 1)
    media = a.mean()
    if 0 < media < BRILHO_MINIMO:
        a = np.clip((a - PRETO) / (1 - PRETO), 0, 1)
        a = a ** max(0.6, float(np.log(BRILHO_MINIMO) / np.log(media)))

    base = Image.fromarray((a * 255 + 0.5).astype(np.uint8))
    realce = a
    for peso, raio in ((CONTRASTE_LOCAL, max(a.shape) / 17), (CONTRASTE_FINO, 2)):
        realce = realce + peso * (a - np.asarray(base.filter(ImageFilter.GaussianBlur(raio)), np.float32) / 255)
    return np.clip(realce, 0, 1)

def converter(img, peso_cor=PESO_COR):
    colunas, linhas = os.get_terminal_size()
    area, proporcao = (ctypes.c_long * 4)(), 2.0
    if JANELA and user32.GetClientRect(JANELA, area) and area[2]:
        medida = (area[3] / linhas) / (area[2] / colunas)
        proporcao = medida if 1.4 < medida < 3 else 2.0

    a = preparar(img, max(1, colunas - 1), max(1, linhas - 2), proporcao, peso_cor)
    altura, largura = a.shape[0] // SUB_Y, a.shape[1] // SUB_X
    blocos = a.reshape(altura, SUB_Y, largura, SUB_X).transpose(0, 2, 1, 3).reshape(-1, SUB_X * SUB_Y)

    tinta, brilho = DESENHOS.mean(axis=1), blocos.mean(axis=1, keepdims=True)
    formas, maximo = DESENHOS - tinta[:, None], tinta.max()
    erro = SUB_X * SUB_Y * (brilho * maximo - tinta) ** 2
    erro += PESO_FORMA * ((formas ** 2).sum(axis=1) - 4 * maximo * (blocos - brilho) @ formas.T)
    margem = " " * ((colunas - largura) // 2)
    return "\n".join(margem + "".join(linha) for linha in LETRAS[erro.argmin(axis=1)].reshape(altura, largura))

def imagem():
    janela = tk.Tk()
    janela.withdraw()
    janela.attributes("-topmost", True)
    try:
        janela.iconbitmap(os.path.join(os.path.dirname(os.path.abspath(__file__)), "explorer.ico"))
    except tk.TclError:
        pass
    caminho = filedialog.askopenfilename(
        title="Escolha uma imagem",
        initialdir="~/Downloads",
        filetypes=[("Imagens", "*.png *.jpg *.jpeg *.webp *.bmp *.gif")],
    )
    janela.destroy()
    if not caminho:
        return

    try:
        img = Image.open(caminho)
        img.load()
    except (OSError, SyntaxError):
        print("Não foi possível abrir essa imagem.")
        input(VOLTAR)
        return

    original = trocar_fonte(Fonte((84, 0, TAMANHO_FONTE << 16, 54, 400), "Consolas"))
    try:
        arte = converter(img)
        limpar_tela()
        print(arte, flush=True)
        input(VOLTAR)
    finally:
        trocar_fonte(original)

def camera():
    import cv2

    captura = cv2.VideoCapture(0)
    if not captura.isOpened():
        print("Não foi possível acessar a câmera.")
        return

    original = trocar_fonte(Fonte((84, 0, TAMANHO_FONTE_CAMERA << 16, 54, 400), "Consolas"))
    limpar_tela()
    print("\x1b[?25l", end="", flush=True)
    try:
        while (leitura := captura.read())[0]:
            img = Image.fromarray(cv2.cvtColor(leitura[1], cv2.COLOR_BGR2RGB))
            print("\x1b[H" + converter(img, peso_cor=0), flush=True)
    except KeyboardInterrupt:
        pass
    finally:
        captura.release()
        print("\x1b[?25h", end="", flush=True)
        trocar_fonte(original)

def main():
    if WINDOWS and not NO_CMD:
        comando = ["conhost.exe", sys.executable, os.path.abspath(__file__)]
        for extra in (subprocess.CREATE_BREAKAWAY_FROM_JOB, 0):
            try:
                subprocess.Popen(comando, env={**os.environ, "ASCIIGENERATOR_NO_CMD": "1"},
                                 creationflags=subprocess.CREATE_NEW_CONSOLE | extra)
                sys.exit()
            except OSError:
                pass
    if JANELA:
        user32.ShowWindow(JANELA, 3)
        user32.SwitchToThisWindow(JANELA, True)
        user32.SetForegroundWindow(JANELA)

    try:
        while True:
            limpar_tela()
            print("######## Gerador de ASCII Art by rato ########")
            print("Por favor maximize o terminal para melhor visualização da imagem")
            print("Escolha o modo:\n[1] Imagem\n[2] Câmera")
            modo = input("Digite 1 ou 2: ").strip()
            limpar_tela()
            if modo == "1":
                imagem()
            elif modo == "2":
                print("Abrindo câmera... Pressione Ctrl+C para parar.")
                time.sleep(1)
                camera()
                input(VOLTAR)
            else:
                print("Opção inválida! Digite 1 ou 2.")
                time.sleep(1.5)
    except KeyboardInterrupt:
        limpar_tela()
        sys.exit()
    except Exception:
        sys.excepthook(*sys.exc_info())
        input("Ocorreu um erro. Pressione Enter para fechar o programa...")

if __name__ == "__main__":
    main()
