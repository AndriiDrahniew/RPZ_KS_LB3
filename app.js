// Налаштування GPS
const WS_URL = "ws://localhost:21701";

// Час, після якого вимір супутника рахується застарілим
const STALE_AFTER_MS = 10000;

// Останні зміни супутників
const satellites = new Map();

// Координати об'єкта, отримані чисельним методом
let numericalPosition = null;

// Координати об'єкта, отримані аналітичним методом
let analyticalCoordinates = null;

// Максимально допустимий часовий розкид вимірювань (мс)
const MAX_TIME_SPREAD_MS = 1000;

// Створення графіку
Plotly.newPlot("gpsPlot", [], {
    title: "Координаты спутников и объекта",
    xaxis: {
        title: "X (км)",
        range: [0, 100],
        dtick: 10,
        zeroline: true
    },
    yaxis: {
        title: "Y (км)",
        range: [0, 100],
        dtick: 10,
        scaleanchor: "x",
        scaleratio: 1,
        zeroline: true
    },
    paper_bgcolor: "#ffffff",
    plot_bgcolor: "#f4f7f8",
    margin: {
        l: 65,
        r: 25,
        t: 60,
        b: 60
    },
    showlegend: true
});

// Підключення до GPS-емулятору
const socket = new WebSocket(WS_URL);

// Підключення успішне
socket.onopen = function () {
    console.log("Підключення до GPS-емулятору встановлено");

    document.getElementById("connectionStatus").textContent =
        "Подключено";

    document.getElementById("statusIndicator").style.background =
        "#48d6a5";
};

// Отримання звіту від супутнику
socket.onmessage = function (event) {
    try {
        const data = JSON.parse(event.data);

        processSatelliteData(data);

    } catch (error) {
        console.error("Помилка обробки повідомлення:", error);
    }
};

// Втрата з'єднання з GPS-емулятором
socket.onclose = function () {
    console.log("З'єднання з GPS-емулятором закрито");

    document.getElementById("connectionStatus").textContent =
        "Отключено";

    document.getElementById("statusIndicator").style.background =
        "#e05252";
};

// Помилка WebSocket
socket.onerror = function (error) {
    console.error("Ошибка WebSocket:", error);
};

function processSatelliteData(data) {

    // Перевірка відповідних полів у повідомленні
    if (
        !data.id ||
        !Number.isFinite(data.x) ||
        !Number.isFinite(data.y) ||
        !Number.isFinite(data.sentAt) ||
        !Number.isFinite(data.receivedAt)
    ) {
        console.warn("Отримано некоректне повідомлення:", data);
        return;
    }

    // Різниця між часом отримання та відправлення повідомлення
    const timeDifference = data.receivedAt - data.sentAt;

    // Перевіряємо коректність різниці часу
    if (timeDifference < 0) {
        console.warn("Некоректна різниця часу:", data);
        return;
    }

    // Дистанція до супутника (300 км/с * різниця часу в секундах)
    const distance = 300 * timeDifference;

    // Зберігаємо інформацію про супутник у Map
    satellites.set(data.id, {
        id: data.id,
        x: data.x,
        y: data.y,
        sentAt: data.sentAt,
        receivedAt: data.receivedAt,
        distance: distance
    });

    // Оновлюємо інформацію на сторінці
    updateSatelliteInterface();

    // Перевіряємо готовність вимірювань та виконуємо розрахунки
    updateMeasurementStatus();

    // Оновлюємо графік з урахуванням нових результатів
    updateSatellitePlot();
}

function updateSatelliteInterface() {

    const satelliteList = document.getElementById("satelliteList");
    const satelliteCount = document.getElementById("satelliteCount");

    const satelliteArray = Array.from(satellites.values());

    // Сортуємо супутники за часом отримання повідомлення (від найновішого до найстарішого)
    satelliteArray.sort((a, b) => b.receivedAt - a.receivedAt);

    satelliteCount.textContent = `${satelliteArray.length} / 3`;

    if (satelliteArray.length === 0) {
        satelliteList.innerHTML =
            '<p class="empty-message">Очікування даних від супутників...</p>';

        return;
    }

    satelliteList.innerHTML = satelliteArray.map((satellite, index) => {

        return `
            <div class="result-item">
                <strong>Супутник ${index + 1}</strong>

                <span>ID: ${satellite.id.slice(0, 8)}...</span>

                <span>
                    Координати: 
                    X: ${satellite.x.toFixed(2)} км,
                    Y: ${satellite.y.toFixed(2)} км
                </span>

                <span>
                    Дистанція: ${satellite.distance.toFixed(3)} км
                </span>
            </div>
        `;

    }).join("");
}

function updateSatellitePlot() {

    const satelliteArray = Array.from(satellites.values());

    const satelliteTrace = {
        x: satelliteArray.map(satellite => satellite.x),
        y: satelliteArray.map(satellite => satellite.y),

        mode: "markers+text",
        type: "scatter",

        name: "Супутники",

        text: satelliteArray.map((satellite, index) =>
            `Супутник ${index + 1}`
        ),

        textposition: "top center",

        marker: {
            size: 13,
            color: "#e05252",
            symbol: "diamond",
            line: {
                color: "#ffffff",
                width: 1
            }
        },

        hovertemplate:
            "X: %{x:.2f} км<br>" +
            "Y: %{y:.2f} км<br>" +
            "<extra>Супутник</extra>"
    };

    // Формуємо масив точок для відображення
    const traces = [satelliteTrace];

    // Додаємо аналітично розраховану позицію
    if (analyticalCoordinates) {
        traces.push({
            x: [analyticalCoordinates.x],
            y: [analyticalCoordinates.y],
            mode: "markers+text",
            type: "scatter",
            name: "Аналітичний метод",
            text: ["Аналітична позиція"],
            textposition: "bottom center",
            marker: {
                size: 15,
                color: "#246bce",
                symbol: "star"
            }
        });
    }

    // Додаємо позицію, отриману чисельним методом
    if (numericalPosition) {
        traces.push({
            x: [numericalPosition.x],
            y: [numericalPosition.y],
            mode: "markers+text",
            type: "scatter",
            name: "Чисельний метод",
            text: ["Чисельна позиція"],
            textposition: "top center",
            marker: {
                size: 13,
                color: "#e09b32",
                symbol: "circle"
            }
        });
    }

    Plotly.react("gpsPlot", traces, {
        title: "Координати супутників і об'єкта",

        xaxis: {
            title: "X (км)",
            range: [0, 100],
            dtick: 10
        },

        yaxis: {
            title: "Y (км)",
            range: [0, 100],
            dtick: 10,
            scaleanchor: "x",
            scaleratio: 1
        },

        paper_bgcolor: "#ffffff",
        plot_bgcolor: "#f4f7f8",

        margin: {
            l: 65,
            r: 25,
            t: 60,
            b: 60
        },

        showlegend: true
    });
}

// Видалення застарілих вимірювань
function removeStaleSatellites() {

    const now = Date.now();
    let changed = false;

    for (const [id, satellite] of satellites) {

        if (now - satellite.receivedAt > STALE_AFTER_MS) {
            satellites.delete(id);
            changed = true;
        }
    }

    if (changed) {
        updateSatelliteInterface();
        updateMeasurementStatus();
        updateSatellitePlot();
    }
}

// Перевіряємо застарілі вимірювання кожну секунду
setInterval(removeStaleSatellites, 1000);

// Отримання трьох найновіших вимірювань
function getLatestMeasurements() {

    const measurements = Array.from(satellites.values());

    // Сортуємо вимірювання за часом отримання
    measurements.sort((a, b) => b.receivedAt - a.receivedAt);

    // Для трилатерації потрібні три супутники
    if (measurements.length < 3) {
        return null;
    }

    return measurements.slice(0, 3);
}

// Перевірка часового розкиду між вимірюваннями
function checkTimeSpread(measurements) {

    if (!measurements || measurements.length !== 3) {
        return {
            valid: false,
            spread: null
        };
    }

    const receivedTimes = measurements.map(item => item.receivedAt);

    // Знаходимо найраніший та найпізніший час
    const minTime = Math.min(...receivedTimes);
    const maxTime = Math.max(...receivedTimes);

    // Обчислюємо часовий розкид
    const spread = maxTime - minTime;

    return {
        valid: spread <= MAX_TIME_SPREAD_MS,
        spread: spread
    };
}


// Оновлення статусу вимірювань та результатів обчислень
function updateMeasurementStatus() {

    const measurements = getLatestMeasurements();

    // Скидаємо попередні результати перед новим розрахунком
    analyticalCoordinates = null;
    numericalPosition = null;

    const timeSpreadElement = document.getElementById("timeSpread");
    const calculationStatusElement =
        document.getElementById("calculationStatus");
    const analyticalPositionElement =
        document.getElementById("analyticalPosition");
    const numericalPositionElement =
        document.getElementById("numericalPosition");

    // Перевіряємо наявність трьох супутників
    if (!measurements) {

        timeSpreadElement.textContent = "—";

        calculationStatusElement.textContent =
            "Очікування трьох супутників";

        calculationStatusElement.style.color = "#e05252";

        analyticalPositionElement.textContent = "Очікування даних";
        numericalPositionElement.textContent = "Очікування даних";

        numericalPosition = null;

        return;
    }

    const result = checkTimeSpread(measurements);

    timeSpreadElement.textContent =
        `${result.spread.toFixed(2)} мс`;

    // Перевіряємо часовий розкид вимірювань
    if (!result.valid) {

        calculationStatusElement.textContent =
            "Занадто великий часовий розкид";

        calculationStatusElement.style.color = "#e05252";

        analyticalPositionElement.textContent =
            "Розрахунок неможливий";

        numericalPositionElement.textContent =
            "Розрахунок неможливий";

        numericalPosition = null;

        return;
    }

    // Виконуємо аналітичний розрахунок
    analyticalCoordinates = calculateAnalyticalPosition(measurements);
    const position = analyticalCoordinates;

    if (!position) {

        calculationStatusElement.textContent =
            "Неможливо розв'язати систему рівнянь";

        calculationStatusElement.style.color = "#e05252";

        analyticalPositionElement.textContent =
            "Помилка розрахунку";

        numericalPositionElement.textContent =
            "Розрахунок неможливий";

        numericalPosition = null;

        return;
    }

    // Відображаємо аналітичні координати
    analyticalPositionElement.textContent =
        `X: ${position.x.toFixed(3)} км, Y: ${position.y.toFixed(3)} км`;

    // Виконуємо чисельний розрахунок
    numericalPosition = calculateNumericalPosition(measurements);

    if (numericalPosition) {

        numericalPositionElement.textContent =
            `X: ${numericalPosition.x.toFixed(3)} км, ` +
            `Y: ${numericalPosition.y.toFixed(3)} км`;

    } else {

        numericalPositionElement.textContent =
            "Помилка чисельного розрахунку";
    }

    calculationStatusElement.textContent =
        "Розрахунок виконано";

    calculationStatusElement.style.color = "#48d6a5";
}

// Аналітичне обчислення координат об'єкта за трьома супутниками
function calculateAnalyticalPosition(measurements) {
    const [s1, s2, s3] = measurements;

    // Формуємо систему лінійних рівнянь
    const A = 2 * (s2.x - s1.x);
    const B = 2 * (s2.y - s1.y);
    const C = s1.distance ** 2 - s2.distance ** 2
        - s1.x ** 2 + s2.x ** 2
        - s1.y ** 2 + s2.y ** 2;

    const D = 2 * (s3.x - s2.x);
    const E = 2 * (s3.y - s2.y);
    const F = s2.distance ** 2 - s3.distance ** 2
        - s2.x ** 2 + s3.x ** 2
        - s2.y ** 2 + s3.y ** 2;

    // Обчислюємо визначник системи
    const determinant = A * E - B * D;

    // Перевіряємо, чи можна розв'язати систему
    if (Math.abs(determinant) < 1e-10) {
        return null;
    }

    // Знаходимо координати об'єкта
    const x = (C * E - B * F) / determinant;
    const y = (A * F - C * D) / determinant;

    if (!Number.isFinite(x) || !Number.isFinite(y)) {
        return null;
    }

    return { x, y };
}

// Чисельне обчислення координат об'єкта методом мінімізації
function calculateNumericalPosition(measurements) {

    // Функція сумарної квадратичної похибки
    function objectiveFunction(point) {

        const x = point[0];
        const y = point[1];

        let totalError = 0;

        for (const satellite of measurements) {

            // Розраховуємо відстань від об'єкта до супутника
            const calculatedDistance = Math.sqrt(
                (x - satellite.x) ** 2 +
                (y - satellite.y) ** 2
            );

            // Обчислюємо різницю між виміряною та розрахованою відстанню
            const error = calculatedDistance - satellite.distance;

            // Додаємо квадрат похибки
            totalError += error ** 2;
        }

        return totalError;
    }

    // Отримуємо початкове наближення аналітичним методом
    const analyticalStart = calculateAnalyticalPosition(measurements);

    if (!analyticalStart) {
        return null;
    }

    const initialPoint = [
        analyticalStart.x,
        analyticalStart.y
    ];

    // Мінімізуємо функцію похибки
    const result = numeric.uncmin(
        objectiveFunction,
        initialPoint
    );

    // Перевіряємо результат оптимізації
    if (
        !result ||
        !result.solution ||
        !result.solution.every(Number.isFinite)
    ) {
        return null;
    }

    return {
        x: result.solution[0],
        y: result.solution[1],
        error: result.f
    };
}
