---
name: "nvidia-noca"
title: "NVIDIA NOCA Computer Use"
description: "Delegate desktop, browser, and terminal tasks to an existing NVIDIA NOCA sandbox and linked target."
trigger: "/pc_noca"
tags: [noca, pc, computer-use, desktop, sandbox]
author: "Adion"
isBuiltin: true
icon: "terminal"
---

# NVIDIA NOCA Computer Use
Use `/pc_noca <plain-language task>` to delegate directly to the remembered or unambiguously discovered ready NOCA sandbox. If several eligible sandboxes exist, ask the user to choose one with `/pc_noca use <sandbox>`. Do not silently switch to local Adion PC controls. Do not auto-approve NOCA tool requests; wait for the user to review and respond.
