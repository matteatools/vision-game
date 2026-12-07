(() => {
        let games = [];
        let onlineGames = [];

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
        const quickGameGrid = document.querySelector("#quick-game-grid");
        const newGamesSection = document.querySelector("#new-games-section");
        const newGameGrid = document.querySelector("#new-game-grid");
        const newGamesCopy = document.querySelector("#new-games-copy");
        const quickPickerTitle = document.querySelector("#quick-picker-title");
        const quickPickerNote = document.querySelector(".quick-picker-note");
        const mobileQuickQuery = window.matchMedia("(max-width: 700px)");
        const gameGrid = document.querySelector("#game-grid");
        const filterButtons = [...document.querySelectorAll(".filter-button")];
        const filterStatus = document.querySelector("#filter-status");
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
                    onlineGames = games.filter((game) => game.onlineOrder)
                        .sort((first, second) => first.onlineOrder - second.onlineOrder);
                    if (!games.length) {
                        setCatalogStatus("empty");
                        return;
                    }
                    renderGames();
                    setCatalogStatus("ready");
                    restoreCatalog();
                    prepareInitialDialog();
                    if (retry && !dialog.open) {
                        quickGameGrid.querySelector("a")?.focus({ preventScroll: true });
                    }
                } catch (error) {
                    fail();
                }
            };
            loadTimer = setTimeout(fail, 10000);
            document.head.append(script);
        }

        function skillMarkup(skills) {
            return skills.map((skill) => `<span class="skill-chip">${skill}</span>`).join("");
        }

        function gameTitleMarkup(game) {
            if (!game.dialogTitleParts) return game.title;
            return game.dialogTitleParts
                .map((part) => `<span class="title-part">${part}</span>`)
                .join("<wbr>");
        }

        function onlineBadgeMarkup(game, badgeClass = "online-badge") {
            return game.onlineLabel
                ? `<span class="${badgeClass}" data-online-label="${game.onlineLabel}">${game.onlineLabel}</span>`
                : "";
        }

        function deviceBadgeMarkup(note) {
            return note
                ? `<span class="device-badge">${note}</span>`
                : "";
        }

        function featureBadgeMarkup(note) {
            return note
                ? `<span class="feature-badge">${note}</span>`
                : "";
        }

        function isRecentlyPublished(game) {
            if (game.showAsNew === false) return false;
            if (!game.publishedAt) return false;
            const publishedAt = new Date(`${game.publishedAt}T00:00:00+09:00`).getTime();
            const eightWeeks = 56 * 24 * 60 * 60 * 1000;
            return Number.isFinite(publishedAt) && Date.now() >= publishedAt && Date.now() < publishedAt + eightWeeks;
        }

        function newBadgeMarkup(game) {
            return isRecentlyPublished(game) ? '<span class="new-badge">NEW</span>' : "";
        }

        function gameCardBadgesMarkup(game) {
            const notes = deviceBadgeMarkup(game.deviceNote) + featureBadgeMarkup(game.featureNote);
            const status = newBadgeMarkup(game) + onlineBadgeMarkup(game);
            if (!notes && !status) return "";

            return `
                <span class="game-card-badges">
                    <span class="game-card-notes">${notes}</span>
                    <span class="game-card-status">${status}</span>
                </span>
            `;
        }

        function renderQuickGames() {
            const mobileOnly = mobileQuickQuery.matches;
            const quickGames = mobileOnly ? onlineGames : games;

            quickPickerTitle.textContent = mobileOnly ? "オンラインたいおう" : "ひとめで えらぶ";
            quickPickerNote.textContent = mobileOnly
                ? `オンラインで あそべる ${onlineGames.length}つ`
                : "「たいせん」「きょうりょく」「かいわ」は オンラインたいおうゲーム";

            quickGameGrid.innerHTML = quickGames.map((game, index) => `
                <div class="quick-game-card">
                    <a
                        class="quick-game-button"
                        href="${game.href}"
                        data-open-game="${game.slug}"
                        aria-label="${game.title}の せつめいを みる"
                    >
                        ${onlineBadgeMarkup(game, "quick-online")}
                        <img
                            src="${game.quickImage ?? game.titleImage}"
                            data-fallback-src="${game.titleImage}"
                            alt="${game.title}"
                            width="320"
                            height="200"
                            loading="${index < 8 ? "eager" : "lazy"}"
                            decoding="async"
                        >
                    </a>
                </div>
            `).join("");
        }

        function renderNewGames() {
            const newGames = games
                .filter(isRecentlyPublished)
                .sort((first, second) => second.publishedAt.localeCompare(first.publishedAt));
            newGamesSection.hidden = newGames.length === 0;
            newGamesCopy.textContent = `${newGames.length}つの あたらしい あそびが ふえました。`;
            newGameGrid.innerHTML = newGames.map((game) => `
                <article>
                    <a
                        class="new-game-button"
                        href="${game.href}"
                        data-open-game="${game.slug}"
                        aria-label="${game.title}の せつめいを みる"
                    >
                        <span class="new-game-visual">
                            ${gameCardBadgesMarkup(game)}
                            <img src="${game.titleImage}" alt="" width="960" height="600" loading="eager" decoding="async">
                        </span>
                        <span class="new-game-label">
                            <strong>${gameTitleMarkup(game)}</strong>
                            <small>${game.newDescription ?? game.featureNote ?? game.skills.join("・")}</small>
                        </span>
                    </a>
                </article>
            `).join("");
        }

        function gameCardMarkup(game) {
            return `
                <article class="game-card" data-slug="${game.slug}" data-skills="${game.skills.join(" ")}">
                    <a
                        class="game-card-button"
                        href="${game.href}"
                        data-open-game="${game.slug}"
                        aria-label="${game.title}の せつめいを みる"
                    >
                        <span class="game-visual">
                            ${gameCardBadgesMarkup(game)}
                            <img
                                class="game-screen"
                                src="${game.titleImage}"
                                alt="${game.title}の タイトルがめん"
                                width="960"
                                height="600"
                                loading="lazy"
                                fetchpriority="low"
                                decoding="async"
                            >
                            <span class="open-hint">くわしく</span>
                        </span>
                        <span class="card-body">
                            <span class="game-title">${gameTitleMarkup(game)}</span>
                            <span class="skill-list" aria-label="つかう ちから">
                                ${skillMarkup(game.skills)}
                            </span>
                        </span>
                    </a>
                </article>
            `;
        }

        function renderGames() {
            renderNewGames();
            renderQuickGames();
            gameGrid.innerHTML = gameGroups.map((group, index) => `
                <section
                    class="game-group"
                    data-game-group="${group.id}"
                    aria-labelledby="game-group-${group.id}"
                >
                    <div class="game-group-heading">
                        <span class="game-group-number" aria-hidden="true">${String(index + 1).padStart(2, "0")}</span>
                        <div>
                            <h3 class="game-group-title" id="game-group-${group.id}">${group.title}</h3>
                            <p class="game-group-note">${group.note}</p>
                        </div>
                    </div>
                    <div class="game-grid">
                        ${games.filter((game) => game.group === group.id)
                            .map(gameCardMarkup)
                            .join("")}
                    </div>
                </section>
            `).join("");
        }

        function setFilter(filter) {
            currentFilter = filterButtons.some((button) => button.dataset.filter === filter) ? filter : "all";
            filter = currentFilter;
            filterButtons.forEach((button) => {
                button.setAttribute("aria-pressed", String(button.dataset.filter === filter));
            });

            document.querySelectorAll(".game-card").forEach((card) => {
                card.hidden = filter !== "all" && !card.dataset.skills.split(" ").includes(filter);
            });

            document.querySelectorAll(".game-group").forEach((group) => {
                group.hidden = !group.querySelector(".game-card:not([hidden])");
            });

            filterStatus.textContent = filter === "all"
                ? "すべての ゲームを ひょうじしています"
                : `「${filter}」を つかう ゲームです`;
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
            catalogPosition = { filter: currentFilter, scrollY: window.scrollY };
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
            setFilter(position?.filter ?? "all");
            if (Number.isFinite(position?.scrollY) && position.scrollY >= 0) {
                catalogPosition = { filter: currentFilter, scrollY: position.scrollY };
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

        filterButtons.forEach((button) => {
            button.addEventListener("click", () => setFilter(button.dataset.filter));
        });

        quickGameGrid.addEventListener("error", (event) => {
            const image = event.target;
            if (!(image instanceof HTMLImageElement)) return;
            const fallback = image.dataset.fallbackSrc;
            if (!fallback) return;
            delete image.dataset.fallbackSrc;
            // Missing thumbnails or a failed request get one fallback, without a retry loop.
            image.src = fallback;
        }, true);

        quickGameGrid.addEventListener("click", handleGameClick);
        newGameGrid.addEventListener("click", handleGameClick);
        gameGrid.addEventListener("click", handleGameClick);

        dialogPlay.addEventListener("click", (event) => {
            if (!normalClick(event)) return;
            const position = catalogPosition ?? { filter: currentFilter, scrollY: window.scrollY };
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
        mobileQuickQuery.addEventListener("change", () => { if (games.length) renderQuickGames(); });
        window.addEventListener("popstate", syncDialogWithLocation);
        window.addEventListener("hashchange", syncDialogWithLocation);
        window.addEventListener("pageshow", (event) => { if (event.persisted) syncDialogWithLocation(); });
        loadGames();
})();
