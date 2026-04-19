import axios from 'axios';

const AI_URL = process.env.AI_SERVICE_URL || 'http://localhost:5001';

export async function getMatchRecommendations(payload: Record<string, unknown>) {
  const { data } = await axios.post(`${AI_URL}/match`, payload);
  return data;
}

export async function getMemberScore(payload: Record<string, unknown>) {
  const { data } = await axios.post(`${AI_URL}/score`, payload);
  return data;
}
