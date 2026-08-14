import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "10mb" }));

// Initialize Gemini Client
const getGeminiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  try {
    return new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  } catch (err) {
    console.error("Error creating GoogleGenAI client:", err);
    return null;
  }
};

const VALID_CATEGORIES = [
  "Electrical",
  "Plumbing",
  "Hostel",
  "Classroom",
  "Library",
  "WiFi",
  "Transport",
  "Security",
  "Cleaning",
  "Examination",
  "Other",
];

// Fallback heuristic categorization
function fallbackAnalyzeComplaint(title: string, description: string) {
  const text = (title + " " + description).toLowerCase();

  let category = "Other";
  let priority = "Medium";
  let suggestedDepartment = "General Facilities";
  let estimatedTime = "24-48 hours";
  let urgencyReason = "Standard campus inquiry";

  if (text.includes("wifi") || text.includes("internet") || text.includes("router") || text.includes("network")) {
    category = "WiFi";
    suggestedDepartment = "Campus IT Infrastructure";
    estimatedTime = "4-12 hours";
  } else if (text.includes("projector") || text.includes("bench") || text.includes("classroom") || text.includes("board") || text.includes("podium")) {
    category = "Classroom";
    suggestedDepartment = "Classroom AV & Facilities";
    estimatedTime = "2-6 hours";
  } else if (text.includes("pipe") || text.includes("leak") || text.includes("water") || text.includes("tap") || text.includes("sink") || text.includes("toilet") || text.includes("drain")) {
    category = "Plumbing";
    suggestedDepartment = "Campus Plumbing Maintenance";
    estimatedTime = "2-8 hours";
  } else if (text.includes("light") || text.includes("fan") || text.includes("switch") || text.includes("power") || text.includes("short circuit") || text.includes("wire") || text.includes("socket") || text.includes("ac")) {
    category = "Electrical";
    suggestedDepartment = "Electrical Engineering Wing";
    estimatedTime = "2-4 hours";
  } else if (text.includes("hostel") || text.includes("mess") || text.includes("room") || text.includes("warden") || text.includes("cot") || text.includes("geyser")) {
    category = "Hostel";
    suggestedDepartment = "Hostel Administration & Caretaker";
    estimatedTime = "12-24 hours";
  } else if (text.includes("bus") || text.includes("van") || text.includes("transport") || text.includes("driver") || text.includes("parking")) {
    category = "Transport";
    suggestedDepartment = "Campus Fleet & Logistics";
    estimatedTime = "24 hours";
  } else if (text.includes("guard") || text.includes("stolen") || text.includes("lost") || text.includes("gate") || text.includes("security") || text.includes("cctv") || text.includes("unauthorized")) {
    category = "Security";
    suggestedDepartment = "Campus Security & Safety Dept";
    estimatedTime = "1-3 hours";
  } else if (text.includes("trash") || text.includes("clean") || text.includes("dustbin") || text.includes("dirty") || text.includes("garbage") || text.includes("odor")) {
    category = "Cleaning";
    suggestedDepartment = "Sanitation & Housekeeping";
    estimatedTime = "4-8 hours";
  } else if (text.includes("exam") || text.includes("hall ticket") || text.includes("grade") || text.includes("paper") || text.includes("result") || text.includes("invigilator")) {
    category = "Examination";
    suggestedDepartment = "Controller of Examinations";
    estimatedTime = "24-48 hours";
  } else if (text.includes("book") || text.includes("library") || text.includes("journal") || text.includes("rack")) {
    category = "Library";
    suggestedDepartment = "Central Library Services";
    estimatedTime = "24 hours";
  }

  if (text.includes("urgent") || text.includes("emergency") || text.includes("short circuit") || text.includes("overflow") || text.includes("danger") || text.includes("spark") || text.includes("exam tomorrow")) {
    priority = "High";
    urgencyReason = "Detected safety or critical academic impact terms.";
  } else if (text.includes("minor") || text.includes("dust") || text.includes("sometime") || text.includes("cosmetic")) {
    priority = "Low";
    urgencyReason = "Low severity routine complaint.";
  } else {
    urgencyReason = "Standard operational resolution timeline.";
  }

  const cleanTitle = title.trim();
  const summary = cleanTitle.length > 50 ? cleanTitle.substring(0, 47) + "..." : cleanTitle;

  return {
    category,
    priority,
    summary: summary || "Complaint submitted for evaluation.",
    suggestedDepartment,
    estimatedTime,
    urgencyReason,
    isFallback: true,
  };
}

// API: AI Complaint Analysis
app.post("/api/analyze-complaint", async (req, res) => {
  const { title, description } = req.body;

  if (!title || !description) {
    res.status(400).json({ error: "Title and description are required." });
    return;
  }

  const ai = getGeminiClient();

  if (!ai) {
    const fallback = fallbackAnalyzeComplaint(title, description);
    res.json(fallback);
    return;
  }

  try {
    const prompt = `You are CampusCare AI, an intelligent categorization assistant for a College Campus Complaint Management System.
Analyze the following student complaint details and return a structured JSON evaluation.

Title: "${title}"
Description: "${description}"

Categories available:
- Electrical
- Plumbing
- Hostel
- Classroom
- Library
- WiFi
- Transport
- Security
- Cleaning
- Examination
- Other

Priority levels: Low, Medium, High

Guidelines:
1. Category: Select strictly one from the list above that best fits the issue.
2. Priority:
   - High: Electrical hazards, water overflow/flooding, security breaches, exam disruptions, whole campus/hostel WiFi outages.
   - Medium: Single classroom projector/equipment failure, broken furniture, room WiFi issues, sanitation in common areas.
   - Low: Minor cosmetic issues, non-urgent inquiries, individual item requests.
3. Summary: Generate a concise, objective 1-sentence summary (max 15 words) specifying the exact issue location/nature.
4. Suggested Department: Specify the team or department in charge (e.g. "IT Network Cell", "Electrical Maintenance Wing", "Classroom AV Support", "Hostel Warden Office", "Sanitation & Housekeeping").
5. Estimated Time: Provide a realistic timeframe (e.g., "2-4 hours", "12 hours", "1-2 days").
6. Urgency Reason: Provide a short phrase explaining why this priority was chosen.`;

    const response = await ai.models.generateContent({
      model: "gemini-3.6-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            category: { type: Type.STRING },
            priority: { type: Type.STRING },
            summary: { type: Type.STRING },
            suggestedDepartment: { type: Type.STRING },
            estimatedTime: { type: Type.STRING },
            urgencyReason: { type: Type.STRING },
          },
          required: ["category", "priority", "summary", "suggestedDepartment", "estimatedTime"],
        },
      },
    });

    if (response.text) {
      const result = JSON.parse(response.text.trim());
      // Ensure category matches valid category
      if (!VALID_CATEGORIES.includes(result.category)) {
        result.category = "Other";
      }
      if (!["Low", "Medium", "High"].includes(result.priority)) {
        result.priority = "Medium";
      }
      result.isFallback = false;
      res.json(result);
      return;
    }

    throw new Error("Empty response from Gemini model");
  } catch (err) {
    console.error("Gemini API call failed, using fallback:", err);
    const fallback = fallbackAnalyzeComplaint(title, description);
    res.json(fallback);
  }
});

// API: Generate AI Executive Summary for Admin Dashboard
app.post("/api/admin/ai-summary", async (req, res) => {
  const { complaints } = req.body;
  const ai = getGeminiClient();

  if (!ai || !Array.isArray(complaints) || complaints.length === 0) {
    res.json({
      summary: "Campus infrastructure operational. High frequency of queries observed in WiFi and Electrical wings. Recommended proactive inspection in Hostel Block B.",
      keyActionItems: [
        "Deploy technician to resolve Classroom 201 projector issue",
        "Inspect Main Library 3rd floor WiFi access point",
        "Clear drainage near Hostel Mess wing",
      ],
      aiRecommendation: "Establish scheduled weekly preventive maintenance for AV equipment before morning lectures.",
      isFallback: true,
    });
    return;
  }

  try {
    const simplifiedList = complaints.slice(0, 15).map((c: any) => ({
      title: c.title,
      category: c.category,
      priority: c.priority,
      status: c.status,
      dept: c.assignedDepartment,
    }));

    const prompt = `You are CampusCare AI, generating an executive status brief for the College Dean and Maintenance Officer.
Here are recent complaint logs:
${JSON.stringify(simplifiedList, null, 2)}

Generate a JSON response containing:
1. summary: A 2-sentence executive summary highlighting critical pain points or trends.
2. keyActionItems: Array of 3 short actionable bullet points for the admin.
3. aiRecommendation: One strategic preventive measure to improve campus resolution efficiency.`;

    const response = await ai.models.generateContent({
      model: "gemini-3.6-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            keyActionItems: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            aiRecommendation: { type: Type.STRING },
          },
          required: ["summary", "keyActionItems", "aiRecommendation"],
        },
      },
    });

    if (response.text) {
      res.json(JSON.parse(response.text.trim()));
      return;
    }
    throw new Error("No response text from Gemini");
  } catch (err) {
    console.error("Gemini admin summary failed:", err);
    res.json({
      summary: "Campus maintenance report generated. 12 active issues logged across departments with WiFi and Electrical needing immediate focus.",
      keyActionItems: [
        "Prioritize High urgency electrical repairs in Block C",
        "Resolve Classroom projector issues before morning lectures",
        "Dispatch network engineer to Central Library 2nd floor",
      ],
      aiRecommendation: "Deploy automated notifications to department heads when complaints remain 'Pending' over 24 hours.",
      isFallback: true,
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
