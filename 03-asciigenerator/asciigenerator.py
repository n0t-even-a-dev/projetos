import os
import sys
import ctypes
import subprocess
import tkinter as tk
from tkinter import filedialog
from PIL import Image
from pathlib import Path
import time
import traceback

rampa = "   .~>>>O$%@"

MARCADOR_REABERTURA = "ASCIIGENERATOR_NO_CMD"

def limpar_tela():
    os.system("cls" if os.name == "nt" else "clear")

def janela_do_console():
    try:
        return ctypes.windll.kernel32.GetConsoleWindow() or 0
    except Exception:
        return 0

def console_classico_visivel():
    if os.environ.get("WT_SESSION") or os.environ.get("TERM_PROGRAM"):
        return False
    hwnd = janela_do_console()
    if not hwnd:
        return False
    try:
        user32 = ctypes.windll.user32
        if not user32.IsWindowVisible(hwnd):
            return False
        classe = ctypes.create_unicode_buffer(64)
        user32.GetClassNameW(hwnd, classe, 64)
        return classe.value == "ConsoleWindowClass"
    except Exception:
        return False

def maximizar_console():
    hwnd = janela_do_console()
    if not hwnd:
        return
    try:
        user32 = ctypes.windll.user32
        user32.ShowWindow(hwnd, 3)
        switch = getattr(user32, "SwitchToThisWindow", None)
        if switch:
            switch(hwnd, True)
        user32.SetForegroundWindow(hwnd)
    except Exception:
        pass

def abrir_no_cmd():
    if os.name != "nt" or os.environ.get(MARCADOR_REABERTURA) == "1":
        return
    if console_classico_visivel():
        return
    env = os.environ.copy()
    env[MARCADOR_REABERTURA] = "1"
    comando = ["conhost.exe", sys.executable, os.path.abspath(__file__)]
    breakaway = getattr(subprocess, "CREATE_BREAKAWAY_FROM_JOB", 0x01000000)
    try:
        try:
            subprocess.Popen(
                comando, env=env,
                creationflags=subprocess.CREATE_NEW_CONSOLE | breakaway,
            )
        except OSError:
            subprocess.Popen(
                comando, env=env,
                creationflags=subprocess.CREATE_NEW_CONSOLE,
            )
        sys.exit(0)
    except Exception:
        pass

def mostrar_ascii(img):
    colunas, linhas = os.get_terminal_size()
    altura = linhas - 2
    largura = int(altura * img.width / img.height * 2)
    margem = " " * ((colunas - largura) // 2)

    try:
        img = img.resize((largura, altura))
    except ValueError:
        return

    img = img.convert("L")
    limpar_tela()

    for y in range(img.height):
        linha = margem
        for x in range(img.width):
            pixel = img.getpixel((x, y))
            linha += rampa[pixel * len(rampa) // 256]
        print(linha)

def imagem():
    explorer_path = Path(__file__).parent / "explorer.ico"

    janela = tk.Tk()
    janela.withdraw()
    janela.attributes("-topmost", True)

    try:
        janela.iconbitmap(explorer_path)
    except:
        pass

    caminho = filedialog.askopenfilename(
        title="Escolha uma imagem",
        initialdir="~/Downloads",
        filetypes=[("Imagens", "*.png *.jpg *.jpeg")],
    )
    janela.destroy()

    if not caminho:
        return

    img = Image.open(caminho)
    mostrar_ascii(img)

def camera():
    import cv2

    captura = cv2.VideoCapture(0)
    if not captura.isOpened():
        print("Não foi possível acessar a câmera.")
        return

    colunas, linhas = os.get_terminal_size()
    tamanho = None
    margem = ""

    limpar_tela()
    sys.stdout.write("\x1b[?25l")
    sys.stdout.flush()

    try:
        while True:
            ok, frame = captura.read()
            if not ok:
                break
            if tamanho is None:
                altura = linhas - 2
                largura = int(altura * frame.shape[1] / frame.shape[0] * 2)
                if largura > colunas:
                    largura = colunas
                    altura = max(1, int(largura * frame.shape[0] / frame.shape[1] / 2))
                tamanho = (largura, altura)
                margem = " " * max(0, (colunas - largura) // 2)
            frame = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            frame = cv2.resize(frame, tamanho, interpolation=cv2.INTER_AREA)
            linhas_ascii = []
            for linha_pixels in frame:
                linhas_ascii.append(
                    margem + "".join(
                        rampa[int(pixel) * len(rampa) // 256] for pixel in linha_pixels
                    )
                )
            sys.stdout.write("\x1b[H" + "\n".join(linhas_ascii) + "\n")
            sys.stdout.flush()
    except KeyboardInterrupt:
        pass
    finally:
        captura.release()
        sys.stdout.write("\x1b[?25h")
        sys.stdout.flush()

abrir_no_cmd()
maximizar_console()

try:
    while True:
        limpar_tela()
        print("######## Gerador de ASCII Art by rato ########")
        print("Por favor maximize o terminal para melhor visualização da imagem")
        print("Escolha o modo:")
        print("[1] Imagem")
        print("[2] Câmera")
        modo = input("Digite 1 ou 2: ").strip()

        if modo == "1":
            limpar_tela()
            imagem()
            input("Pressione Enter para voltar ao menu ou Ctrl+C para sair...")
        elif modo == "2":
            limpar_tela()
            print("Abrindo câmera... Pressione Ctrl+C para parar.")
            time.sleep(1)
            camera()
            limpar_tela()
            input("Pressione Enter para voltar ao menu ou Ctrl+C para sair...")
        else:
            limpar_tela()
            print("Opção inválida! Digite 1 ou 2.")
            time.sleep(1.5)

except KeyboardInterrupt:
    limpar_tela()
    exit()
except Exception:
    traceback.print_exc()
    input("Ocorreu um erro. Pressione Enter para sair...")
