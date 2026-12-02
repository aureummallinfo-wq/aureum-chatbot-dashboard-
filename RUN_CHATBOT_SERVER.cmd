@echo off
cd /d "C:\Users\hp\Desktop\Chatbot Multi Level Dashboard"
npm run dev -- --port 3001 >> dev-server-persistent.out.log 2>> dev-server-persistent.err.log
