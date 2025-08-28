# AI Video Trailer Maker 🎬

> **Transform any video into engaging trailers automatically with AI-powered editing, music synchronization, and smart reframing.**

[![CI/CD](https://github.com/your-org/ai-video-trailer-maker/actions/workflows/ci.yml/badge.svg)](https://github.com/your-org/ai-video-trailer-maker/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0-blue.svg)](https://www.typescriptlang.org/)
[![Python](https://img.shields.io/badge/Python-3.11-blue.svg)](https://www.python.org/)
[![Next.js](https://img.shields.io/badge/Next.js-14-black.svg)](https://nextjs.org/)

## 🎯 What is AI Video Trailer Maker?

**AI Video Trailer Maker** is a revolutionary cloud-based platform that automatically transforms long-form videos into engaging, professional-quality trailers. Using advanced AI and machine learning, it analyzes video content, identifies highlights, synchronizes music, and creates compelling trailers optimized for social media platforms.

## 🚀 What does it do?

### Core Capabilities
- **🎥 Intelligent Video Analysis**: Automatically detects shot boundaries, faces, motion, and speech patterns
- **🎵 Music Synchronization**: Analyzes BPM, key, and energy to create beat-snapped edits
- **✂️ Smart Edit Planning**: Generates edit plans with pacing curves and highlight scoring
- **📝 Caption Generation**: Creates accurate captions with ASR, translation, and styling
- **🔄 Smart Reframing**: Automatically crops videos for different aspect ratios while tracking subjects
- **🎨 Brand Integration**: Applies custom fonts, colors, logos, and graphics
- **📱 Multi-Platform Export**: Optimizes for TikTok, Instagram, YouTube, and Twitter
- **⚡ GPU-Accelerated Rendering**: Fast, high-quality video processing

### Workflow
1. **Upload** your video (up to 60 minutes)
2. **AI Analysis** detects shots, scores highlights, and analyzes audio
3. **Edit Planning** creates beat-snapped timeline with pacing curves
4. **Customization** add captions, graphics, and brand elements
5. **Export** to multiple platforms with optimized presets

## 💡 Benefits

### For Content Creators
- **⏱️ Save Hours**: Transform 60-minute videos into trailers in minutes, not hours
- **🎯 Increase Engagement**: AI-optimized pacing and highlight selection
- **📈 Boost Reach**: Multi-platform optimization for maximum visibility
- **🎵 Professional Quality**: Beat-snapped edits and music synchronization
- **🔄 Consistent Output**: Maintain brand consistency across all content

### For Businesses
- **💰 Cost Effective**: Eliminate expensive video editing services
- **⚡ Rapid Deployment**: Create marketing content in real-time
- **🎨 Brand Control**: Customizable templates and brand kits
- **📊 Analytics Ready**: Optimized for platform algorithms
- **🔒 Enterprise Security**: KMS encryption, RLS, and compliance

### For Agencies
- **📦 Batch Processing**: Handle multiple clients and projects simultaneously
- **🎭 Template System**: Reusable brand kits and graphics
- **📋 License Management**: Automated attribution and compliance
- **🔧 API Access**: Integrate with existing workflows
- **📈 Scalable**: Handle high-volume production demands

## 🏗️ Architecture

This is a **monorepo** containing:

```
ai-video-trailer-maker/
├── frontend/          # Next.js 14 React application
├── api/              # NestJS REST API
├── workers/          # FastAPI Python workers
├── infra/            # Infrastructure & deployment
└── docs/             # Documentation
```

### Tech Stack

**Frontend**
- Next.js 14 (App Router)
- React 18 + TypeScript
- Tailwind CSS + Headless UI
- Framer Motion + React Player

**Backend**
- NestJS (API)
- FastAPI (Workers)
- PostgreSQL 16 + Redis
- NATS (Message Queue)

**AI/ML**
- OpenCV (Computer Vision)
- Whisper (ASR)
- Librosa (Audio Analysis)
- FFmpeg (Video Processing)

**Infrastructure**
- Docker + Docker Compose
- GitHub Actions (CI/CD)
- AWS S3 + CloudFront
- Prometheus + Grafana

## 🚀 Quick Start

### Prerequisites
- Node.js 18+
- Python 3.11+
- Docker & Docker Compose
- FFmpeg (for local development)

### Development Setup

1. **Clone the repository**
   ```bash
   git clone https://github.com/your-org/ai-video-trailer-maker.git
   cd ai-video-trailer-maker
   ```

2. **Start infrastructure**
   ```bash
   docker-compose -f docker-compose.dev.yml up -d
   ```

3. **Setup environment**
   ```bash
   cp env.example .env
   # Edit .env with your configuration
   ```

4. **Install dependencies**
   ```bash
   # Frontend
   cd frontend && npm install
   
   # API
   cd ../api && npm install
   
   # Workers
   cd ../workers && poetry install
   ```

5. **Start development servers**
   ```bash
   # Terminal 1: Frontend
   cd frontend && npm run dev
   
   # Terminal 2: API
   cd api && npm run start:dev
   
   # Terminal 3: Workers
   cd workers && poetry run uvicorn src.main:app --reload
   ```

6. **Open your browser**
   ```
   Frontend: http://localhost:3000
   API: http://localhost:3001
   Workers: http://localhost:8000
   ```

## 📖 Documentation

- [API Documentation](docs/api.md)
- [Architecture Overview](docs/architecture.md)
- [Deployment Guide](docs/deployment.md)
- [Contributing Guidelines](CONTRIBUTING.md)

## 🧪 Testing

```bash
# Unit tests
npm run test:unit
poetry run pytest workers/tests/

# Integration tests
npm run test:integration
poetry run pytest workers/tests/test_integration_flow.py

# E2E tests
npm run test:e2e

# Performance tests
poetry run python workers/src/core/load_testing.py
```

## 📊 Performance Targets

- **60-minute video analysis**: <6 minutes p95
- **30s 1080×1920 render**: <90 seconds p95
- **Caption burn-in**: <15 seconds p95
- **Preview generation**: <10 seconds p95

## 🔒 Security

- **KMS Encryption**: All secrets encrypted with AWS KMS
- **Row Level Security**: Database-level access control
- **Rate Limiting**: Multi-level rate limiting per workspace/IP
- **Signed URLs**: Secure, time-limited access to assets
- **Audit Logging**: Complete audit trail for compliance

## ♿ Accessibility

- **WCAG 2.1 AA Compliant**: Full accessibility support
- **Screen Reader**: ARIA labels and semantic HTML
- **Keyboard Navigation**: Complete keyboard accessibility
- **High Contrast**: Support for high contrast mode
- **Reduced Motion**: Respects user motion preferences

## 🤝 Contributing

We welcome contributions! Please see our [Contributing Guidelines](CONTRIBUTING.md) for details.

### Development Workflow
1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🆘 Support

- **Documentation**: [docs/](docs/)
- **Issues**: [GitHub Issues](https://github.com/your-org/ai-video-trailer-maker/issues)
- **Discussions**: [GitHub Discussions](https://github.com/your-org/ai-video-trailer-maker/discussions)
- **Email**: support@ai-video-trailer-maker.com

## 🙏 Acknowledgments

- **FFmpeg**: Video processing foundation
- **OpenCV**: Computer vision capabilities
- **Whisper**: Speech recognition
- **Librosa**: Audio analysis
- **Next.js**: Frontend framework
- **NestJS**: Backend framework

---

**Made with ❤️ by the AI Video Trailer Maker Team**

*Transform your videos into viral content with the power of AI! 🎬✨*
