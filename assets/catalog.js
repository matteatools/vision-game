(() => {
        let games = [];

        const gameGroups = [
            {
                id: "find",
                title: "さがして みつける",
                note: "よくみて、かくれたものを みつけよう"
            },
            {
                id: "remember",
                title: "おぼえて みわける",
                note: "おぼえたことや ちがいを みわけよう"
            },
            {
                id: "follow",
                title: "めで おいかける・たどる",
                note: "うごきや みちを めで おいかけよう"
            },
            {
                id: "compare",
                title: "くらべて ぴったり",
                note: "おおきさや かたちを くらべよう"
            },
            {
                id: "think",
                title: "つないで かんがえる",
                note: "つなぎかたを かんがえて ひらめこう"
            },
            {
                id: "logic",
                title: "ろんりてきに かんがえる",
                note: "ヒントを くらべて、じゅんばんや こたえを すじみちだてて かんがえよう"
            },
            {
                id: "language",
                title: "こくごのちから",
                note: "もじを よんだり、かいたり、ことばを みつけよう"
            },
            {
                id: "math",
                title: "さんすうのちから",
                note: "すうじや けいさんの しくみを たのしく かんがえよう"
            },
            {
                id: "communication",
                title: "コミュニケーションゲーム",
                note: "いっしょに あそんだり、けっかを はなしたりしよう"
            }
        ];

        const catalogScript = document.querySelector("#game-catalog");
        const catalogContent = document.querySelector("#catalog-content");
        const catalogStatus = document.querySelector("#catalog-status");
        const catalogMessage = document.querySelector("#catalog-message");
        const catalogRetry = document.querySelector("#catalog-retry");
        const gameGrid = document.querySelector("#game-grid");
        const quickGrid = document.querySelector("#quick-grid");
        const searchInput = document.querySelector("#game-search");
        const groupSelect = document.querySelector("#game-group-filter");
        const skillSelect = document.querySelector("#game-skill-filter");
        const viewButtons = [...document.querySelectorAll("[data-catalog-view]")];
        const filterStatus = document.querySelector("#filter-status");
        const filterContext = document.querySelector("#filter-context");
        const resetButton = document.querySelector("#catalog-reset");
        const emptyResults = document.querySelector("#catalog-empty");
        const dialogNotes = document.querySelector("#dialog-notes");
        const searchIndex = new Map();
        const cards = new Map();
        const dialog = document.querySelector("#game-dialog");
        const dialogClose = document.querySelector("#dialog-close");
        const dialogImage = document.querySelector("#dialog-image");
        const dialogTitle = document.querySelector("#dialog-title");
        const dialogDescription = document.querySelector("#dialog-description");
        const dialogSkills = document.querySelector("#dialog-skills");
        const dialogPlay = document.querySelector("#dialog-play");
        let lastDialogTrigger = null;
        let closingDialog = false;
        let currentFilter = "all";
        let currentGroup = "all";
        let currentView = null;
        let catalogPosition = null;
        let dataScript = null;
        let loadAttempt = 0;
        let loadTimer = null;
        const returnStateKey = `game-park-return:${new URL(".", location.href).pathname}`;

        function setCatalogStatus(state) {
            catalogContent.hidden = state !== "ready";
            catalogStatus.hidden = state === "ready";
            catalogStatus.dataset.state = state;
            catalogContent.setAttribute("aria-busy", String(state === "loading"));
            catalogRetry.hidden = state === "ready";
            catalogRetry.disabled = state === "loading";
            catalogRetry.textContent = state === "loading" ? "よみこみちゅう…" : "もういちど よみこむ";
            catalogMessage.textContent = {
                loading: "ゲームいちらんを よみこんでいます。",
                error: "ゲームいちらんを よみこめませんでした。もういちど ためしてね。",
                empty: "いまは ひょうじできる ゲームが ありません。",
                ready: ""
            }[state];
        }

        function loadGames(retry = false) {
            const attempt = ++loadAttempt;
            clearTimeout(loadTimer);
            dataScript?.remove();
            setCatalogStatus("loading");
            const script = document.createElement("script");
            const source = new URL(catalogScript.dataset.gamesSrc, document.baseURI);
            if (retry) source.searchParams.set("retry", String(Date.now()));
            script.src = source.href;
            script.async = true;
            dataScript = script;
            window.GAME_DATA = undefined;
            const fail = () => {
                if (attempt !== loadAttempt) return;
                clearTimeout(loadTimer);
                setCatalogStatus("error");
            };
            script.onerror = fail;
            script.onload = () => {
                if (attempt !== loadAttempt) return;
                clearTimeout(loadTimer);
                try {
                    const data = window.GAME_DATA;
                    if (!Array.isArray(data) || !data.every((game) => game && typeof game === "object" && typeof game.published === "boolean")) {
                        throw new Error("Invalid catalog data");
                    }
                    const published = data.filter((game) => game.published);
                    const valid = published.every((game) =>
                        [game.slug, game.title, game.href, game.titleImage, game.playImage, game.description]
                            .every((value) => typeof value === "string" && value.length > 0)
                        && Array.isArray(game.skills) && game.skills.every((skill) => typeof skill === "string")
                        && gameGroups.some((group) => group.id === game.group)
                    );
                    if (!valid) throw new Error("Invalid published game");
                    games = published;
                    if (!games.length) {
                        setCatalogStatus("empty");
                        return;
                    }
                    renderGames();
                    setCatalogStatus("ready");
                    restoreCatalog();
                    prepareInitialDialog();
                    if (retry && !dialog.open) {
                        searchInput.focus({ preventScroll: true });
                    }
                } catch (error) {
                    fail();
                }
            };
            loadTimer = setTimeout(fail, 10000);
            document.head.append(script);
        }

        function escapeHtml(value) {
            return String(value).replace(/[&<>"']/g, (character) => ({
                "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
            }[character]));
        }

        function skillMarkup(skills) {
            return skills.map((skill) => `<span class="skill-chip">${escapeHtml(skill)}</span>`).join("");
        }

        function normalizeSearch(value) {
            return value.normalize("NFKC").toLowerCase()
                .replace(/[ァ-ヶ]/g, (character) => String.fromCharCode(character.charCodeAt(0) - 0x60))
                .replace(/[\s\p{P}\p{S}]/gu, "");
        }

        function isRecent(date) {
            const dateAtMidnight = Date.parse(date + "T00:00:00+09:00");
            const eightWeeks = 56 * 24 * 60 * 60 * 1000;
            return Date.now() >= dateAtMidnight && Date.now() < dateAtMidnight + eightWeeks;
        }

        function isRecentlyPublished(game) {
            return game.showAsNew !== false && isRecent(game.publishedAt);
        }

        function recentReleaseDate(game) {
            if (isRecent(game.updatedAt)) return game.updatedAt;
            return isRecentlyPublished(game) ? game.publishedAt : "";
        }

        function gameCardMarkup(game, index) {
            const group = gameGroups.find((item) => item.id === game.group);
            const notes = [game.deviceNote, game.featureNote].filter(Boolean);
            const badges = (isRecent(game.updatedAt) ? '<span class="renewal-badge">リニューアル</span>'
                : isRecentlyPublished(game) ? '<span class="new-badge">NEW</span>' : "")
                + (game.onlineOrder ? `<span class="online-badge" data-online-label="${escapeHtml(game.onlineLabel ?? "")}">オンライン${game.onlineLabel ? `・${escapeHtml(game.onlineLabel)}` : ""}</span>` : "");
            return `
                <article class="game-card" data-slug="${escapeHtml(game.slug)}" data-game-group="${game.group}">
                    <a class="game-card-button" href="${escapeHtml(game.href)}"
                        data-open-game="${escapeHtml(game.slug)}" aria-label="${escapeHtml(game.title)}の せつめいを みる">
                        <span class="game-visual">
                            <img class="game-screen" src="${escapeHtml(game.quickImage ?? game.titleImage)}"
                                data-fallback-src="${escapeHtml(game.titleImage)}" alt="" width="320" height="200"
                                loading="${index < 8 ? "eager" : "lazy"}" decoding="async">
                        </span>
                        <span class="card-body">
                            <span class="game-category">${group.title}</span>
                            <span class="game-title">${escapeHtml(game.title)}</span>
                            ${badges ? `<span class="game-card-status">${badges}</span>` : ""}
                            ${notes.map((note) => `<span class="game-note">${escapeHtml(note)}</span>`).join("")}
                        </span>
                    </a>
                </article>
            `;
        }

        function quickGameMarkup(game, index) {
            return `<li><a class="quick-game" href="${escapeHtml(game.href)}"
                data-open-game="${escapeHtml(game.slug)}" aria-label="${escapeHtml(game.title)}の せつめいを みる">
                <span class="quick-visual"><img src="${escapeHtml(game.quickImage ?? game.titleImage)}"
                    data-fallback-src="${escapeHtml(game.titleImage)}" alt="" width="320" height="200"
                    loading="${index < 8 ? "eager" : "lazy"}" decoding="async">
                    ${isRecent(game.updatedAt) ? '<span class="renewal-badge quick-renewal">リニューアル</span>' : ""}
                </span>
                <span class="quick-title">${escapeHtml(game.title)}</span>
            </a></li>`;
        }

        function renderGames() {
            const skills = [...new Set(games.flatMap((game) => game.skills))];
            groupSelect.replaceChildren(new Option("すべて", "all"));
            gameGroups.forEach((group) => {
                const count = games.filter((game) => game.group === group.id).length;
                if (count) groupSelect.add(new Option(`${group.title}（${count}）`, group.id));
            });
            skillSelect.replaceChildren(new Option("すべて", "all"));
            skills.forEach((skill) => {
                const count = games.filter((game) => game.skills.includes(skill)).length;
                skillSelect.add(new Option(`${skill}（${count}）`, skill));
            });
            viewButtons.forEach((button) => {
                const view = button.dataset.catalogView;
                const count = games.filter((game) => view === "new" ? recentReleaseDate(game) : view === "online" ? game.onlineOrder : true).length;
                button.querySelector(".view-count").textContent = count;
            });
            searchIndex.clear();
            games.forEach((game) => {
                const group = gameGroups.find((item) => item.id === game.group);
                // Include existing metadata, without maintaining a second list of search keywords.
                searchIndex.set(game.slug, normalizeSearch([
                    game.title, game.description, ...game.skills, group.title,
                    game.deviceNote, game.featureNote, game.seo?.playTitle, game.seo?.playDescription,
                    game.seo?.guideTitle, game.seo?.guideDescription
                ].filter(Boolean).join(" ")));
            });
            quickGrid.innerHTML = games.map(quickGameMarkup).join("");
            gameGrid.replaceChildren();
            cards.clear();
        }

        function applyFilters() {
            const terms = searchInput.value.trim().split(/\s+/).map(normalizeSearch).filter(Boolean);
            const active = currentView !== null || currentGroup !== "all" || currentFilter !== "all" || terms.length > 0;
            // The overview is always available; build detailed cards only when requested.
            if (active && !cards.size) {
                gameGrid.innerHTML = games.map(gameCardMarkup).join("");
                gameGrid.querySelectorAll(".game-card").forEach((card) => cards.set(card.dataset.slug, card));
            }
            gameGrid.hidden = !active;
            const ordered = [...games];
            if (currentView === "new") {
                ordered.sort((a, b) => {
                    const highlightOrder = Number(Boolean(a.newLast)) - Number(Boolean(b.newLast));
                    return highlightOrder || recentReleaseDate(b).localeCompare(recentReleaseDate(a))
                        || Number(isRecentlyPublished(b)) - Number(isRecentlyPublished(a));
                });
            }
            if (currentView === "online") ordered.sort((a, b) => (a.onlineOrder ?? Infinity) - (b.onlineOrder ?? Infinity));
            let count = 0;
            ordered.forEach((game) => {
                const visible = active && (currentView !== "new" || recentReleaseDate(game))
                    && (currentView !== "online" || Boolean(game.onlineOrder))
                    && (currentGroup === "all" || game.group === currentGroup)
                    && (currentFilter === "all" || game.skills.includes(currentFilter))
                    && terms.every((term) => searchIndex.get(game.slug).includes(term));
                const card = cards.get(game.slug);
                if (card) {
                    card.hidden = !visible;
                    gameGrid.append(card);
                }
                if (visible) count++;
            });
            viewButtons.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.catalogView === currentView)));
            groupSelect.value = currentGroup;
            skillSelect.value = currentFilter;
            filterStatus.textContent = active ? `${games.length} ゲームのうち ${count} ゲーム` : "ことばや しゅるいを えらぶと、ここに でるよ。";
            resetButton.hidden = !active;
            emptyResults.hidden = !active || count > 0;
            const group = gameGroups.find((item) => item.id === currentGroup);
            filterContext.textContent = group ? `${group.title}：${group.note}` : (currentView === "online"
                ? "オンラインで たいせん・きょうりょく・かいわが できる ゲームです。"
                : currentView === "new" ? "さいきんふえたゲームです。" : "");
        }

        function setFilters(position = {}) {
            // Old unfiltered visits must not reopen the formerly automatic full list.
            currentView = viewButtons.some((button) => button.dataset.catalogView === position.view)
                && (position.view !== "all" || position.layoutVersion === 3) ? position.view : null;
            currentGroup = [...groupSelect.options].some((option) => option.value === position.group) ? position.group : "all";
            currentFilter = [...skillSelect.options].some((option) => option.value === position.filter) ? position.filter : "all";
            searchInput.value = typeof position.query === "string" ? position.query.slice(0, 100) : "";
            applyFilters();
        }

        function getCatalogPosition(scrollY = window.scrollY) {
            return { layoutVersion: 3, filter: currentFilter, group: currentGroup, view: currentView, query: searchInput.value, scrollY };
        }

        function updateHistory(state, hash, push = false) {
            try {
                const url = new URL(location.href);
                url.hash = hash;
                history[push ? "pushState" : "replaceState"](state, "", url);
            } catch (error) {
                // The catalog and close button remain usable when history is unavailable.
            }
        }

        function rememberCatalog() {
            catalogPosition = getCatalogPosition();
            updateHistory({ ...history.state, parkCatalog: catalogPosition }, location.hash);
        }

        function restoreCatalog() {
            let position = history.state?.parkCatalog;
            try {
                const saved = JSON.parse(sessionStorage.getItem(returnStateKey) || "null");
                if (!position && location.hash === "#games" && saved && Date.now() - saved.savedAt < 1800000) {
                    position = saved;
                }
            } catch (error) {
                // Restoring the list is optional when browser storage is blocked.
            }
            setFilters(position ?? {});
            // Older layouts used a much longer list; retain their filter, but not their pixel position.
            if (position?.layoutVersion === 3 && Number.isFinite(position.scrollY) && position.scrollY >= 0) {
                catalogPosition = getCatalogPosition(position.scrollY);
                requestAnimationFrame(() => requestAnimationFrame(() => {
                    window.scrollTo({ top: position.scrollY, behavior: "instant" });
                }));
            }
        }

        function openGame(slug, addHistory = true) {
            const game = games.find((item) => item.slug === slug);
            if (!game) return;
            if (dialog.open && dialog.dataset.slug === slug) return;
            if (addHistory) {
                if (!dialog.open) rememberCatalog();
                updateHistory({ ...history.state, parkDialog: slug }, slug, !dialog.open);
            }

            dialog.dataset.slug = game.slug;
            dialogTitle.textContent = "";
            if (game.dialogTitleParts) {
                game.dialogTitleParts.forEach((part, index) => {
                    if (index > 0) dialogTitle.append(document.createElement("wbr"));
                    const titlePart = document.createElement("span");
                    titlePart.className = "title-part";
                    titlePart.textContent = part;
                    dialogTitle.append(titlePart);
                });
            } else {
                (game.dialogTitleLines ?? [game.title]).forEach((line, index) => {
                    if (index > 0) dialogTitle.append(document.createElement("br"));
                    dialogTitle.append(line);
                });
            }
            dialogDescription.textContent = game.description;
            dialogNotes.replaceChildren();
            const renewalNote = isRecent(game.updatedAt) ? "リニューアル" : "";
            [renewalNote, game.deviceNote, game.featureNote].filter(Boolean).forEach((note) => {
                const item = document.createElement("span");
                item.textContent = note;
                dialogNotes.append(item);
            });
            dialogNotes.hidden = !dialogNotes.children.length;
            dialogSkills.innerHTML = skillMarkup(game.skills);
            dialogPlay.href = game.href;
            dialogImage.src = game.playImage.includes("?v=")
                ? game.playImage
                : `${game.playImage}?v=20261021`;
            dialogImage.alt = `${game.title}の プレイがめん`;

            if (!dialog.open) {
                dialog.showModal();
            }

        }

        function closeGame() {
            if (!dialog.open || closingDialog) return;
            if (history.state?.parkDialog === dialog.dataset.slug && location.hash === `#${dialog.dataset.slug}`) {
                closingDialog = true;
                history.back();
            } else {
                updateHistory({ ...history.state, parkDialog: null }, "games");
                dialog.close();
            }
        }

        function syncDialogWithLocation() {
            closingDialog = false;
            const slug = location.hash.slice(1);
            if (games.some((game) => game.slug === slug)) {
                openGame(slug, false);
            } else if (dialog.open) {
                dialog.close();
            }
        }

        function prepareInitialDialog() {
            const slug = location.hash.slice(1);
            if (!games.some((game) => game.slug === slug)) return;
            if (history.state?.parkDialog === slug) {
                openGame(slug, false);
            } else {
                updateHistory({ ...history.state, parkDialog: null }, "games");
                if (!catalogPosition) document.querySelector("#games").scrollIntoView({ behavior: "instant" });
                openGame(slug);
            }
        }

        const normalClick = (event) => event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;

        function handleGameClick(event) {
            const button = event.target.closest("[data-open-game]");
            if (!button || !normalClick(event)) return;
            event.preventDefault();
            lastDialogTrigger = button;
            openGame(button.dataset.openGame);
        }

        function changeFilters() {
            applyFilters();
            rememberCatalog();
        }

        viewButtons.forEach((button) => {
            button.addEventListener("click", () => {
                currentView = button.dataset.catalogView;
                changeFilters();
            });
        });
        searchInput.addEventListener("input", (event) => { if (!event.isComposing) changeFilters(); });
        searchInput.addEventListener("compositionend", changeFilters);
        groupSelect.addEventListener("change", () => { currentGroup = groupSelect.value; changeFilters(); });
        skillSelect.addEventListener("change", () => { currentFilter = skillSelect.value; changeFilters(); });
        document.querySelectorAll("[data-reset-catalog]").forEach((button) => {
            button.addEventListener("click", () => {
                setFilters();
                rememberCatalog();
                searchInput.focus({ preventScroll: true });
            });
        });

        catalogContent.addEventListener("error", (event) => {
            const image = event.target;
            if (!(image instanceof HTMLImageElement)) return;
            const fallback = image.dataset.fallbackSrc;
            if (!fallback) return;
            delete image.dataset.fallbackSrc;
            // Missing thumbnails or a failed request get one fallback, without a retry loop.
            image.src = fallback;
        }, true);
        gameGrid.addEventListener("click", handleGameClick);
        quickGrid.addEventListener("click", handleGameClick);

        dialogPlay.addEventListener("click", (event) => {
            if (!normalClick(event)) return;
            const position = catalogPosition ?? getCatalogPosition();
            try {
                sessionStorage.setItem(returnStateKey, JSON.stringify({ ...position, savedAt: Date.now() }));
            } catch (error) {
                // Navigation must work even if session storage is unavailable.
            }
            updateHistory({ ...history.state, parkDialog: null, parkCatalog: position }, "games");
            dialog.close();
        });

        dialogClose.addEventListener("click", closeGame);
        dialog.addEventListener("cancel", (event) => {
            event.preventDefault();
            closeGame();
        });

        dialog.addEventListener("click", (event) => {
            if (event.target === dialog) {
                closeGame();
            }
        });

        dialog.addEventListener("close", () => {
            closingDialog = false;
            if (lastDialogTrigger?.isConnected) {
                lastDialogTrigger.focus({ preventScroll: true });
            }
        });

        catalogRetry.addEventListener("click", () => loadGames(true));
        window.addEventListener("popstate", syncDialogWithLocation);
        window.addEventListener("hashchange", syncDialogWithLocation);
        window.addEventListener("pageshow", (event) => { if (event.persisted) syncDialogWithLocation(); });
        loadGames();
})();
