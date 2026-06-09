import { GoogleGenAI, Type } from "@google/genai";

// Initialize the API client
const apiKey = process.env.API_KEY || ''; 
const ai = new GoogleGenAI({ apiKey });

export const generateStrategicInsight = async (contextData: string): Promise<string> => {
  if (!apiKey) return "API Key is missing. Please configure the environment.";

  try {
    const model = 'gemini-3-flash-preview';
    const prompt = `
      You are the Central Orchestration Agent (The Revenue Brain) for a workforce management platform.
      Analyze the following system state and provide a concise, strategic executive summary (max 3 sentences).
      Focus on risks, opportunities, and recommended actions.

      System Data:
      ${contextData}
    `;

    const response = await ai.models.generateContent({
      model: model,
      contents: prompt,
    });

    return response.text || "Unable to generate insight.";
  } catch (error) {
    console.error("Gemini API Error:", error);
    return "AI Insight temporarily unavailable.";
  }
};

export const generateDashboardWidget = async (userQuery: string): Promise<any> => {
  if (!apiKey) throw new Error("API Key missing");

  try {
    const model = 'gemini-3-flash-preview';
    
    // Schema definition for the expected JSON output
    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: "A professional title for the chart" },
        type: { type: Type.STRING, enum: ["bar", "line", "area", "pie"], description: "The type of chart to render" },
        sqlQuery: { type: Type.STRING, description: "The SQL query that would generate this data based on a schema like: employees(id, role, cost, utilization), projects(id, revenue, margin)" },
        xAxisKey: { type: Type.STRING, description: "Key for X axis" },
        dataKey: { type: Type.STRING, description: "Key for data values" },
        explanation: { type: Type.STRING, description: "Brief explanation of the data" },
        data: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              value: { type: Type.NUMBER }
            }
          }
        }
      },
      required: ["title", "type", "sqlQuery", "xAxisKey", "dataKey", "data", "explanation"]
    };

    const prompt = `
      You are a Data Analyst AI for a Workforce Management System.
      Convert the user's natural language query into a visualization configuration.
      Generate realistic mock data relevant to an enterprise workforce context (e.g., Utilization, Cost, Margin, Headcount).
      
      User Query: "${userQuery}"
      
      Return JSON only.
    `;

    const response = await ai.models.generateContent({
      model: model,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: responseSchema,
      }
    });

    return JSON.parse(response.text || "{}");
  } catch (error) {
    console.error("Gemini Viz Error:", error);
    throw new Error("Failed to generate visualization");
  }
};