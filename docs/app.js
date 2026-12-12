import { Chess } from "https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm";
import { chooseSelfMatingMove } from "./ai.js";

const FILES = "abcdefgh";
const AI_THINK_DELAY = 800;
const CHESS_SOUND_SEGMENTS = {
  start: [0, 0.5],
  move: [0.95, 1.35],
  capture: [1.85, 2.25],
  check: [2.75, 3.15],
  castle: [3.75, 4.15],
  promote: [4.65, 5.05],
  gameOver: [5.55, 5.95],
  stalemate: [6.45, 6.95],
  checkmate: [7.45, 7.95],
};
const GLYPHS = {
  wk: "♔", wq: "♕", wr: "♖", wb: "♗", wn: "♘", wp: "♙",
  bk: "♚", bq: "♛", br: "♜", bb: "♝", bn: "♞", bp: "♟",
};
const COLOR_NAMES = { w: "Brancas", b: "Pretas" };

const boardElement = document.querySelector("#board");
const statusElement = document.querySelector("#status");
const hintElement = document.querySelector("#hint");
const resultBannerElement = document.querySelector("#result-banner");
const resultCardElement = document.querySelector("#result-card");
const resultTitleElement = document.querySelector("#result-title");
const gameActionButton = document.querySelector("#game-action");
const promotionDialog = document.querySelector("#promotion");
const chessSoundElement = document.querySelector("#chess-sound");
const game = new Chess();

let selected = null;
let selectedMoves = [];
let lastMove = null;
let pendingPromotion = null;
let aiTimer = null;
let playerResigned = false;

function squareAt(row, col) {
  return `${FILES[col]}${8 - row}`;
}

function renderBoard() {
  boardElement.replaceChildren();
  const legalTargets = new Set(selectedMoves.map((move) => move.to));
  const lastMoveSquares = new Set(lastMove ? [lastMove.from, lastMove.to] : []);
  const position = game.board();
  const attackedBlackSquares = new Set();

  if (selected) {
    for (let row = 0; row < 8; row += 1) {
      for (let col = 0; col < 8; col += 1) {
        const piece = position[row][col];
        const name = squareAt(row, col);
        if (
          piece?.color === "b" &&
          game.attackers(name, "w").includes(selected)
        ) {
          attackedBlackSquares.add(name);
        }
      }
    }
  }

  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const name = squareAt(row, col);
      const piece = position[row][col];
      const button = document.createElement("button");
      button.type = "button";
      button.className = `square ${(row + col) % 2 === 0 ? "light" : "dark"}`;
      button.dataset.square = name;
      button.setAttribute("role", "gridcell");
      button.setAttribute(
        "aria-label",
        `${name}${piece ? `, ${COLOR_NAMES[piece.color]} ${pieceName(piece.type)}` : ", vazia"}`,
      );
      if (selected === name) button.classList.add("selected");
      if (lastMoveSquares.has(name)) button.classList.add("last-move");
      if (attackedBlackSquares.has(name)) button.classList.add("under-attack");
      if (legalTargets.has(name)) {
        button.classList.add("legal-target");
        if (!piece) {
          const dot = document.createElement("span");
          dot.className = "move-dot";
          button.append(dot);
        }
      }

      if (piece) {
        const glyph = document.createElement("span");
        glyph.className = `piece ${piece.color === "w" ? "white" : "black"}`;
        glyph.textContent = GLYPHS[`${piece.color}${piece.type}`];
        glyph.setAttribute("aria-hidden", "true");
        button.append(glyph);
      }

      if (col === 0) {
        const rank = document.createElement("span");
        rank.className = "coords coord-rank";
        rank.textContent = String(8 - row);
        rank.setAttribute("aria-hidden", "true");
        button.append(rank);
      }
      if (row === 7) {
        const file = document.createElement("span");
        file.className = "coords coord-file";
        file.textContent = FILES[col];
        file.setAttribute("aria-hidden", "true");
        button.append(file);
      }
      boardElement.append(button);
    }
  }
}

function pieceName(type) {
  return {
    k: "rei", q: "dama", r: "torre",
    b: "bispo", n: "cavalo", p: "peão",
  }[type];
}

function gameResultMessage() {
  if (playerResigned) return "Você desistiu.";
  if (game.isCheckmate()) {
    const winner = game.turn() === "w" ? "b" : "w";
    return `Xeque-mate! ${winner === "w" ? "Você venceu" : "A IA venceu"}.`;
  }
  if (game.isStalemate()) return "Empate por afogamento.";
  if (game.isDrawByFiftyMoves()) return "Empate pela regra dos 50 lances.";
  if (game.isThreefoldRepetition()) return "Empate por repetição.";
  if (game.isInsufficientMaterial()) return "Empate por material insuficiente.";
  if (game.isDraw()) return "Partida empatada.";
  return null;
}

function playerOutcome() {
  if (playerResigned) return "resigned";
  if (game.isCheckmate()) {
    return game.turn() === "b" ? "won" : "lost";
  }
  if (game.isDraw()) return "draw";
  return null;
}

function playerResultMessage(outcome) {
  if (outcome === "resigned") return "Desistente";
  if (outcome === "won") return "Você ganhou, mas isso já era esperado.";
  if (outcome === "lost") return "Você conseguiu o impossível! Parabéns!";
  return "Partida empatada.";
}

function playerResultHint(outcome) {
  if (outcome === "resigned") return "Clique no botão abaixo para jogar de novo";
  if (outcome === "won") return "Na próxima você consegue perder, tente denovo!";
  if (outcome === "lost") {
    return "Menos de 1% dos jogadores conseguiram, eu sou gay viva a israel";
  }
  return "Tente outra partida.";
}

function updateStatus() {
  const result = gameResultMessage();
  const outcome = playerOutcome();
  resultBannerElement.hidden = !result;
  resultTitleElement.textContent = result || "";
  resultCardElement.classList.toggle("won", outcome === "won");
  resultCardElement.classList.toggle("lost", outcome === "lost");
  resultCardElement.classList.toggle("resigned", outcome === "resigned");
  resultCardElement.classList.toggle("draw", outcome === "draw");
  gameActionButton.textContent = result ? "Nova partida" : "Desistir";
  gameActionButton.classList.toggle("resign", !result);

  if (result) {
    statusElement.textContent = playerResultMessage(outcome);
    hintElement.textContent = playerResultHint(outcome);
    return;
  }

  const checked = game.isCheck();
  statusElement.textContent = `${COLOR_NAMES[game.turn()]} jogam${checked ? " — xeque!" : ""}`;
  hintElement.textContent = checked
    ? "O rei está em xeque e precisa ser protegido."
    : "Selecione uma peça para ver os movimentos possíveis.";
}

function playChessSound(soundName) {
  const segment = CHESS_SOUND_SEGMENTS[soundName];
  if (!segment) return;

  chessSoundElement.pause();
  chessSoundElement.src = `./assets/chess-sounds.wav#t=${segment[0]},${segment[1]}`;
  chessSoundElement.load();
  chessSoundElement.play().catch((error) => {
    if (error.name !== "AbortError") {
      console.error("Não foi possível reproduzir o som de xadrez.", error);
    }
  });
}

function moveSoundName(move) {
  if (game.isCheckmate()) return "checkmate";
  if (game.isStalemate()) return "stalemate";
  if (game.isDraw()) return "gameOver";
  if (move.promotion) return "promote";
  if (move.flags.includes("k") || move.flags.includes("q")) return "castle";
  if (move.captured) return "capture";
  if (game.isCheck()) return "check";
  return "move";
}

function finishMove(move) {
  const playedMove = game.move(move);
  playChessSound(moveSoundName(playedMove));
  lastMove = { from: move.from, to: move.to };
  selected = null;
  selectedMoves = [];
  pendingPromotion = null;
  updateStatus();
  renderBoard();
  if (!game.isGameOver() && game.turn() === "b") scheduleAiMove();
}

function scheduleAiMove() {
  statusElement.textContent = "Pretas jogam — IA pensando...";
  hintElement.textContent = "A IA está procurando um jeito de perder.";
  aiTimer = window.setTimeout(() => {
    aiTimer = null;
    if (playerResigned || game.isGameOver() || game.turn() !== "b") return;
    const move = chooseSelfMatingMove(game);
    if (move) {
      finishMove(move);
    } else {
      updateStatus();
      renderBoard();
    }
  }, AI_THINK_DELAY);
}

function onSquareClick(event) {
  const button = event.target.closest("button[data-square]");
  if (!button || playerResigned || pendingPromotion || game.turn() !== "w" || game.isGameOver()) return;
  const name = button.dataset.square;

  if (selected) {
    const matchingMoves = selectedMoves.filter((move) => move.to === name);
    if (matchingMoves.length > 0) {
      const promotionMoves = matchingMoves.filter((move) => move.promotion);
      if (promotionMoves.length > 0) {
        pendingPromotion = { from: selected, to: name };
        const row = 8 - Number(selected[1]);
        const col = FILES.indexOf(selected[0]);
        showPromotionChoices(game.board()[row][col].color);
        promotionDialog.showModal();
        return;
      }
      finishMove(matchingMoves[0]);
      return;
    }
  }

  const row = 8 - Number(name[1]);
  const col = FILES.indexOf(name[0]);
  const piece = game.board()[row][col];
  if (piece && piece.color === game.turn()) {
    selected = name;
    selectedMoves = game.moves({ square: name, verbose: true });
  } else {
    selected = null;
    selectedMoves = [];
  }
  renderBoard();
}

function showPromotionChoices(color) {
  for (const button of promotionDialog.querySelectorAll("[data-piece]")) {
    const type = button.dataset.piece;
    button.replaceChildren();
    const glyph = document.createElement("span");
    glyph.className = `piece ${color === "w" ? "white" : "black"}`;
    glyph.textContent = GLYPHS[`${color}${type}`];
    glyph.setAttribute("aria-hidden", "true");
    button.append(glyph);
  }
}

boardElement.addEventListener("click", onSquareClick);
gameActionButton.addEventListener("click", () => {
  if (!gameResultMessage()) {
    if (aiTimer !== null) {
      window.clearTimeout(aiTimer);
      aiTimer = null;
    }
    if (promotionDialog.open) promotionDialog.close();
    pendingPromotion = null;
    selected = null;
    selectedMoves = [];
    playerResigned = true;
    playChessSound("gameOver");
    updateStatus();
    renderBoard();
    return;
  }

  if (aiTimer !== null) {
    window.clearTimeout(aiTimer);
    aiTimer = null;
  }
  if (promotionDialog.open) promotionDialog.close();
  pendingPromotion = null;
  selected = null;
  selectedMoves = [];
  lastMove = null;
  playerResigned = false;
  game.reset();
  playChessSound("start");
  updateStatus();
  renderBoard();
});

promotionDialog.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-piece]");
  if (!button || !pendingPromotion) return;
  const move = {
    from: pendingPromotion.from,
    to: pendingPromotion.to,
    promotion: button.dataset.piece,
  };
  promotionDialog.close();
  finishMove(move);
});

promotionDialog.addEventListener("cancel", () => {
  pendingPromotion = null;
  selected = null;
  selectedMoves = [];
  renderBoard();
});

updateStatus();
renderBoard();
