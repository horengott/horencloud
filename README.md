<p align="center">
  <img src="docs/logo.png" alt="horencloud logo" width="120">
</p>

<h1 align="center">horencloud</h1>

<p align="center">
  <strong>Personal cloud storage integrated into Telegram as a Mini App.</strong>
</p>

<p align="center">
  Store, access and manage your files without leaving Telegram.
</p>

<p align="center">
  <img src="https://img.shields.io/github/stars/horengott/horencloud?style=flat-square&color=yellow" alt="Stars">
  <img src="https://img.shields.io/github/forks/horengott/horencloud?style=flat-square&color=blue" alt="Forks">
  <img src="https://img.shields.io/badge/status-in%20development-orange?style=flat-square" alt="Status">
  <img src="https://img.shields.io/badge/license-PolyForm%20Noncommercial-lightgrey?style=flat-square" alt="License">
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Python-3776AB?style=flat-square&logo=python&logoColor=white">
  <img src="https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white">
  <img src="https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white">
  <img src="https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black">
  <img src="https://img.shields.io/badge/Cloudflare%20R2-F38020?style=flat-square&logo=cloudflare&logoColor=white">
</p>

<p align="center">
  <a href="https://t.me/horencloud_bot">
    <img src="https://img.shields.io/badge/OPEN%20MINI%20APP-TELEGRAM-26A5E4?style=for-the-badge&logo=telegram&logoColor=white" alt="Open in Telegram">
  </a>
</p>

---

## About

**horencloud** is a personal cloud storage platform built as a Telegram Mini App. It allows users to store and access their files directly from Telegram without installing a separate application.

The project combines a Python backend, a lightweight web frontend, a PostgreSQL database and S3-compatible object storage.

The main goal of this project is to gain hands-on experience building a real full-stack application and working through the entire software development lifecycle: from initial planning and system architecture to development, deployment and production maintenance.

horencloud is currently focused on image storage. Support for videos, documents and other file formats is planned for future releases.

## Preview

<p align="center">
  <img src="docs/screen_1.jpg" width="40%" alt="horencloud interface">
  &nbsp;&nbsp;
  <img src="docs/screen_2.jpg" width="40%" alt="horencloud cloud storage">
</p>

## Features

- Native integration with Telegram Mini Apps.
- Cloud-based image storage.
- Access to stored images directly from Telegram.
- Lightweight frontend without external frameworks.
- REST API built with FastAPI.
- S3-compatible object storage.
- File access through presigned URLs.
- PostgreSQL database with managed migrations.
- Cloud-hosted infrastructure.

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| Programming language | Python |
| Backend | FastAPI |
| Data validation | Pydantic |
| ORM | SQLAlchemy |
| Database | PostgreSQL |
| Database driver | asyncpg |
| Database migrations | Alembic |
| Telegram bot | Aiogram |
| Frontend | HTML, CSS, JavaScript |
| Object storage | Cloudflare R2 |
| Storage SDK | Boto3 |
| Backend hosting | Northflank |
| Database hosting | Neon |

## Architecture

horencloud follows a client-server architecture, separating the user interface, application logic, database and file storage.

The Telegram Mini App communicates with the FastAPI backend, while PostgreSQL is used to manage application data. Files are stored separately in Cloudflare R2.

Boto3 is used to interact with the S3-compatible storage API and generate presigned URLs for file operations.

```mermaid
flowchart TD
    U["User"] --> T["Telegram"]

    T --> B["Telegram Bot · Aiogram"]
    T --> F["Telegram Mini App"]

    B -. Opens .-> F

    F["Frontend · HTML / CSS / JS"] <-->|HTTP / REST API| A["FastAPI · Render"]

    A --> P["Pydantic"]
    A --> S["SQLAlchemy"]

    S <-->|asyncpg| D[("PostgreSQL · Neon")]
    M["Alembic"] -. Migrations .-> D

    A <-->|Boto3 / S3 API| R[("Cloudflare R2")]
    A -->|Presigned URLs| F
    F <-->|File operations| R

    classDef telegram fill:#229ED9,color:#fff,stroke:#229ED9
    classDef backend fill:#009688,color:#fff,stroke:#009688
    classDef database fill:#4169E1,color:#fff,stroke:#4169E1
    classDef storage fill:#F38020,color:#fff,stroke:#F38020

    class T,B telegram
    class A,P,S backend
    class D,M database
    class R storage
```

### Infrastructure

The application currently uses three main cloud services:

- **Render** — hosts the FastAPI backend.
- **Neon** — provides a managed PostgreSQL database.
- **Cloudflare R2** — provides S3-compatible object storage.

A future migration to **Amazon Web Services (AWS)** is planned as the project grows. Since the storage layer already uses Boto3 and an S3-compatible API, this should simplify the transition to Amazon S3.

## Project Structure

```text
horencloud/
│
├── app/                  # Backend application
├── bot/                  # Telegram bot
├── frontend/             # HTML, CSS and JavaScript
├── migrations/          # Alembic database migrations
├── scripts/             # Utility scripts
│
├── docs/                 # Visual assets
│   ├── logo.png
│   ├── screen_1.jpg
│   └── screen_2.jpg
│
├── .gitignore
├── alembic.ini           # Alembic configuration
├── requirements.txt      # Python dependencies
├── LICENSE               # Project license
└── README.md
```

## Getting Started

You can clone the repository and run the project locally for personal, educational or testing purposes.

### Prerequisites

Before running the application, make sure you have:

- Python 3 installed.
- Git installed.
- A PostgreSQL database.
- A Telegram bot token from [@BotFather](https://t.me/BotFather).
- A Cloudflare R2 bucket with API credentials.

### 1. Clone the repository

```bash
git clone https://github.com/horengott/horencloud.git
cd horencloud
```

### 2. Create a virtual environment

```bash
python -m venv .venv
```

Activate the virtual environment.

**Linux / macOS:**

```bash
source .venv/bin/activate
```

**Windows:**

```powershell
.venv\Scripts\activate
```

### 3. Install dependencies

```bash
pip install -r requirements.txt
```

### 4. Configure environment variables

Create a `.env` file in the root directory of the project.

```bash
touch .env
```

The application requires configuration values for:

- PostgreSQL database connection.
- Telegram bot token.
- Cloudflare R2 endpoint.
- Cloudflare R2 access key.
- Cloudflare R2 secret key.
- Storage bucket name.
- Application secrets and URLs.

Check the application configuration for the exact environment variable names.

> [!IMPORTANT]
> Never commit your `.env` file, bot token, database credentials or storage API keys to a public repository.

### 5. Apply database migrations

```bash
alembic upgrade head
```

This creates or updates the database structure using the existing Alembic migrations.

### 6. Start the backend

Use Uvicorn to start the FastAPI application.

For example, if the application entry point is `app/main.py`:

```bash
uvicorn app.main:app --reload
```

The local API should then be available at:

```text
http://127.0.0.1:8000
```

FastAPI interactive API documentation, if enabled:

```text
http://127.0.0.1:8000/docs
```

### 7. Configure the Telegram Mini App

Create a Telegram bot using [@BotFather](https://t.me/BotFather) and configure the Mini App URL.

For testing inside Telegram, the frontend must be accessible through a public HTTPS URL.

You can also try the hosted version of horencloud directly through Telegram:

**[@horencloud_bot](https://t.me/horencloud_bot)**

## Roadmap

The project is under active development. Future updates will focus on expanding supported file formats, improving the user experience and developing a more scalable infrastructure.

- [x] Telegram Mini App integration.
- [x] FastAPI backend.
- [x] PostgreSQL database integration.
- [x] Cloudflare R2 object storage.
- [x] Image storage support.
- [x] Initial cloud deployment.
- [ ] Video storage support.
- [ ] PDF file support.
- [ ] TXT file support.
- [ ] DOC and DOCX file support.
- [ ] Support for additional file formats.
- [x] Improved file management.
- [ ] Automated testing.
- [x] Performance optimization.
- [ ] Migration to Oracle infrastructure.*

*in the last update i changed server to northflank to avoid turning off by inactivity

actual version has been optimised yet

## Contributing

This project was created primarily for educational purposes and practical software development experience.

Feedback, suggestions and bug reports are welcome. Feel free to open an issue or submit a pull request.

All contributions and uses of the project must follow the project license.

## License

This project is distributed under the **PolyForm Noncommercial License 1.0.0**.

You are free to clone, study, modify and test this project for personal, educational and other permitted noncommercial purposes.

Commercial use is not permitted under this license.

See the [LICENSE](LICENSE) file for the full license terms.

---

<p align="center">
  <img src="docs/logo.png" width="40" alt="horencloud">
</p>

<p align="center">
  <strong>horencloud</strong>
  <br>
  Your personal cloud, inside Telegram.
</p>

<p align="center">
  Developed by <a href="https://github.com/horengott">horengott</a>
</p>
