# Dynamic Scheduling Lab GUI

React viewer for the Scoreboard / Tomasulo cycle-accurate simulators used in this course project.

## Run

```bash
cd gui
npm install
npm run dev
```

Open the local URL Vite prints (usually `http://localhost:5173`).

## Features

- Choose **Scoreboard** or **Tomasulo**
- Edit instruction sequence and FU counts / latencies
- Step cycle-by-cycle through Instruction Status, FU / Reservation Station tables, and register status
- Logic mirrors `src/scoreboard.py` and `src/tomasulo.py`
