// server/index.js
const path = require("path");
const express = require("express");
const paypalRouter = require("./routes/paypal");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use("/api/paypal", paypalRouter);

// Serve the static site from the repo root.
app.use(express.static(path.join(__dirname, "..")));

app.listen(PORT, () => {
  console.log(`PayLink running at http://localhost:${PORT}`);
});
