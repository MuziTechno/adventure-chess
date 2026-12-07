// === ČÁST A: DATABÁZE ÚLOH A OŘEZ POSTAVIČEK ===
const PUZZLES = [
    { fen: "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3", moves: ["g7g6", "h5f7"] },
    { fen: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1", moves: ["g8f8", "d1d8"] },
    { fen: "r2qkb1r/pp2nppp/3p4/2pNN1B1/2BnP3/3P4/PPP2PPP/R2bK2R b KQkq - 1 8", moves: ["d1d5", "d5f6", "g7f6", "c4f7"] },
    { fen: "2kr3r/ppp2ppp/2n5/3q4/3P4/2P2N2/PP3PPP/R2Q1RK1 b - - 0 12", moves: ["d5f3", "d1f3"] },
    { fen: "r1b1k2r/ppppqppp/2n2n2/4p3/1bB1P3/2NP1N2/PPP2PPP/R1BQK2R b KQkq - 0 6", moves: ["b4c3", "b2c3"] },
    { fen: "3r2k1/5ppp/8/8/8/8/5PPP/3RR1K1 b - - 0 1", moves: ["d8d1", "e1d1"] },
    { fen: "r1bqk2r/pppp1ppp/2n5/4p3/2B1n3/5N2/PPPP1PPP/RNBQ1RK1 b kq - 1 5", moves: ["d7d5", "c4d5", "d8d5"] },
    { fen: "4r1k1/pp3ppp/8/8/2B5/8/PP3PPP/4R1K1 b - - 0 1", moves: ["e8e1", "c4f1"] },
    { fen: "r2qk2r/ppp2ppp/2np1n2/2b1p1B1/2B1P1b1/2NP1N2/PPP2PPP/R2Q1RK1 b kq - 2 7", moves: ["c6d4", "c3d5"] },
    { fen: "6k1/pp3ppp/8/3N4/8/8/PP3PPP/6K1 b - - 0 1", moves: ["g8f8", "d5c7"] }
];

const SPRITE_MAP = {
    wP: { sheet: "knights", col: 0, row: 0 },
    wN: { sheet: "knights", col: 1, row: 0 },
    wB: { sheet: "knights", col: 2, row: 0 },
    wR: { sheet: "knights", col: 1, row: 1 },
    wQ: { sheet: "knights", col: 2, row: 1 },
    wK: { sheet: "knights", col: 3, row: 1 },
    bP: { sheet: "orcs", col: 0, row: 0 },
    bN: { sheet: "orcs", col: 1, row: 0 },
    bB: { sheet: "orcs", col: 2, row: 0 },
    bR: { sheet: "orcs", col: 0, row: 1 },
    bQ: { sheet: "orcs", col: 2, row: 1 },
    bK: { sheet: "orcs", col: 3, row: 1 }
};

const spriteCache = {};

function loadImage(src) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = src;
    });
}

function extractTransparentSprite(img, col, row) {
    const cellW = Math.floor(img.width / 4);
    const cellH = Math.floor(img.height / 2);
    const canvas = document.createElement("canvas");
    canvas.width = cellW;
    canvas.height = cellH;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, col * cellW, row * cellH, cellW, cellH, 0, 0, cellW, cellH);

    const imgData = ctx.getImageData(0, 0, cellW, cellH);
    const data = imgData.data;
    const visited = new Uint8Array(cellW * cellH);
    const stack = [];

    for (let x = 0; x < cellW; x++) {
        stack.push(x, 0, x, cellH - 1);
    }
    for (let y = 0; y < cellH; y++) {
        stack.push(0, y, cellW - 1, y);
    }

    while (stack.length > 0) {
        const y = stack.pop();
        const x = stack.pop();
        if (x < 0 || x >= cellW || y < 0 || y >= cellH) continue;
        const pos = y * cellW + x;
        if (visited[pos]) continue;
        visited[pos] = 1;

        const idx = pos * 4;
        if (data[idx] > 228 && data[idx + 1] > 225 && data[idx + 2] > 225) {
            data[idx + 3] = 0;
            stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
        }
    }

    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL("image/png");
}

async function initSprites() {
    try {
        const [knightsImg, orcsImg] = await Promise.all([
            loadImage("set_knights.png"),
            loadImage("set_orcs.png")
        ]);
        for (const [key, info] of Object.entries(SPRITE_MAP)) {
            const src = info.sheet === "knights" ? knightsImg : orcsImg;
            spriteCache[key] = extractTransparentSprite(src, info.col, info.row);
        }
    } catch (e) {
        console.warn("Chyba načtení obrázků postav:", e);
    }
}
// === ČÁST B: STAV HRY, VYKRESLENÍ DESKY A ÚLOH ===
const MAX_PLAYER_HP = 5;
const MAX_ENEMY_HP = 10;

let playerHP = MAX_PLAYER_HP;
let enemyHP = MAX_ENEMY_HP;
let currentPuzzleIndex = 0;
let puzzleMoveStep = 0;
let game = new Chess();
let selectedSquare = null;
let lastMove = null;
let inputLocked = false;

const gridOverlay = document.getElementById("grid-overlay");
const boardWrapper = document.getElementById("board-wrapper");
const footerStatus = document.getElementById("footer-status");

function buildGridDOM() {
    gridOverlay.innerHTML = "";
    const files = ["a", "b", "c", "d", "e", "f", "g", "h"];
    const ranks = ["8", "7", "6", "5", "4", "3", "2", "1"];

    for (let r = 0; r < 8; r++) {
        for (let f = 0; f < 8; f++) {
            const sqName = files[f] + ranks[r];
            const sqDiv = document.createElement("div");
            sqDiv.className = "square";
            sqDiv.dataset.square = sqName;
            sqDiv.addEventListener("click", () => onSquareClick(sqName));
            gridOverlay.appendChild(sqDiv);
        }
    }
}

function updateHUD() {
    document.getElementById("player-hp-text").textContent = playerHP + "/" + MAX_PLAYER_HP;
    document.getElementById("enemy-hp-text").textContent = enemyHP + "/" + MAX_ENEMY_HP;
    document.getElementById("player-hp-bar").style.width = ((playerHP / MAX_PLAYER_HP) * 100) + "%";
    document.getElementById("enemy-hp-bar").style.width = ((enemyHP / MAX_ENEMY_HP) * 100) + "%";
}

function renderBoard() {
    const squares = gridOverlay.querySelectorAll(".square");
    const validMoves = selectedSquare ? game.moves({ square: selectedSquare, verbose: true }) : [];

    squares.forEach(sqDiv => {
        const sq = sqDiv.dataset.square;
        sqDiv.className = "square";
        sqDiv.innerHTML = "";

        if (sq === selectedSquare) sqDiv.classList.add("selected");
        if (lastMove && (sq === lastMove.from || sq === lastMove.to)) {
            sqDiv.classList.add("last-move");
        }

        const moveInfo = validMoves.find(m => m.to === sq);
        if (moveInfo) {
            sqDiv.classList.add(moveInfo.captured ? "valid-capture" : "valid-move");
        }

        const piece = game.get(sq);
        if (piece) {
            const key = piece.color + piece.type.toUpperCase();
            const pDiv = document.createElement("div");
            pDiv.className = "piece";
            if (spriteCache[key]) {
                pDiv.style.backgroundImage = "url('" + spriteCache[key] + "')";
            }
            sqDiv.appendChild(pDiv);
        }
    });
}

function loadPuzzle(index) {
    const puzzle = PUZZLES[index % PUZZLES.length];
    game.load(puzzle.fen);
    puzzleMoveStep = 0;
    selectedSquare = null;
    lastMove = null;
    inputLocked = true;
    renderBoard();
    footerStatus.textContent = "NEPŘÍTEL ÚTOČÍ...";

    setTimeout(() => {
        const uci = puzzle.moves[0];
        const moveObj = game.move({
            from: uci.slice(0, 2),
            to: uci.slice(2, 4),
            promotion: "q"
        });
        if (moveObj) {
            lastMove = { from: moveObj.from, to: moveObj.to };
            puzzleMoveStep = 1;
        }
        renderBoard();
        inputLocked = false;
        footerStatus.textContent = "NAJDI NEJLEPŠÍ TAH!";
    }, 550);
}
// === ČÁST C: TAHY HRÁČE, ANIMACE ZÁSAHŮ A START HRY ===
function onSquareClick(sq) {
    if (inputLocked) return;

    const piece = game.get(sq);
    if (piece && piece.color === "w") {
        selectedSquare = (selectedSquare === sq) ? null : sq;
        renderBoard();
        return;
    }

    if (selectedSquare) {
        const legalMoves = game.moves({ square: selectedSquare, verbose: true });
        const chosenMove = legalMoves.find(m => m.to === sq);
        if (chosenMove) {
            handlePlayerMove(chosenMove);
        } else {
            selectedSquare = null;
            renderBoard();
        }
    }
}

function handlePlayerMove(moveObj) {
    const puzzle = PUZZLES[currentPuzzleIndex % PUZZLES.length];
    const expectedUci = puzzle.moves[puzzleMoveStep];
    const playerUci = moveObj.from + moveObj.to;

    game.move(moveObj);
    const isCheckmate = game.in_checkmate();
    const isCorrect = (playerUci === expectedUci) || isCheckmate;

    lastMove = { from: moveObj.from, to: moveObj.to };
    selectedSquare = null;
    inputLocked = true;
    renderBoard();

    if (isCorrect) {
        puzzleMoveStep++;
        if (!isCheckmate && puzzleMoveStep < puzzle.moves.length) {
            footerStatus.textContent = "DOBŘE! POKRAČUJ...";
            setTimeout(() => {
                const replyUci = puzzle.moves[puzzleMoveStep];
                const replyMove = game.move({
                    from: replyUci.slice(0, 2),
                    to: replyUci.slice(2, 4),
                    promotion: "q"
                });
                if (replyMove) {
                    lastMove = { from: replyMove.from, to: replyMove.to };
                    puzzleMoveStep++;
                }
                renderBoard();
                inputLocked = false;
            }, 450);
        } else {
            triggerCombatEffect(true, moveObj.from, moveObj.to);
        }
    } else {
        triggerCombatEffect(false, moveObj.to, moveObj.from);
    }
}

function getSquareCenter(sqName) {
    const sqEl = gridOverlay.querySelector('[data-square="' + sqName + '"]');
    const wrapRect = boardWrapper.getBoundingClientRect();
    const sqRect = sqEl.getBoundingClientRect();
    return {
        x: sqRect.left - wrapRect.left + sqRect.width / 2,
        y: sqRect.top - wrapRect.top + sqRect.height / 2
    };
}

function triggerCombatEffect(playerWon, fromSq, toSq) {
    const start = getSquareCenter(fromSq);
    const end = getSquareCenter(toSq);

    const proj = document.createElement("div");
    proj.className = "projectile " + (playerWon ? "player-magic" : "enemy-magic");
    proj.style.left = (start.x - 9) + "px";
    proj.style.top = (start.y - 9) + "px";
    boardWrapper.appendChild(proj);

    requestAnimationFrame(() => {
        proj.style.left = (end.x - 9) + "px";
        proj.style.top = (end.y - 9) + "px";
    });

    setTimeout(() => {
        proj.remove();

        boardWrapper.classList.remove("shake");
        void boardWrapper.offsetWidth;
        boardWrapper.classList.add("shake");

        const targetPiece = gridOverlay.querySelector('[data-square="' + toSq + '"] .piece');
        if (targetPiece) targetPiece.classList.add("piece-hit");

        const dmg = document.createElement("div");
        dmg.className = "floating-dmg";
        dmg.textContent = "-1 HP";
        dmg.style.color = playerWon ? "#82b1ff" : "#ff5252";
        dmg.style.left = end.x + "px";
        dmg.style.top = (end.y - 10) + "px";
        boardWrapper.appendChild(dmg);
        setTimeout(() => dmg.remove(), 900);

        if (playerWon) {
            enemyHP = Math.max(0, enemyHP - 1);
            footerStatus.textContent = "ZÁSAH! NEPŘÍTEL ZTRÁCÍ 1 HP";
        } else {
            playerHP = Math.max(0, playerHP - 1);
            footerStatus.textContent = "CHYBA! NEPŘÍTEL ZAÚTOČIL (-1 HP)";
        }
        updateHUD();

        setTimeout(() => {
            if (enemyHP <= 0) {
                showEndModal(true);
            } else if (playerHP <= 0) {
                showEndModal(false);
            } else if (playerWon) {
                currentPuzzleIndex++;
                loadPuzzle(currentPuzzleIndex);
            } else {
                game.undo();
                renderBoard();
                inputLocked = false;
                footerStatus.textContent = "ZKUS TO ZNOVU!";
            }
        }, 750);
    }, 260);
}

function showEndModal(victory) {
    const modal = document.getElementById("modal");
    const title = document.getElementById("modal-title");
    const desc = document.getElementById("modal-desc");

    if (victory) {
        title.textContent = "VÍTĚZSTVÍ!";
        title.style.color = "#ffd54f";
        desc.textContent = "Porazil jsi orčí hlídku v Elwynnském lese!";
    } else {
        title.textContent = "PORÁŽKA";
        title.style.color = "#ff5252";
        desc.textContent = "Tvá družina padla v boji. Zkus to znovu!";
    }
    modal.style.display = "flex";
}

function restartBattle() {
    document.getElementById("modal").style.display = "none";
    playerHP = MAX_PLAYER_HP;
    enemyHP = MAX_ENEMY_HP;
    currentPuzzleIndex++;
    updateHUD();
    loadPuzzle(currentPuzzleIndex);
}

(async function boot() {
    buildGridDOM();
    updateHUD();
    await initSprites();
    loadPuzzle(0);
})();
