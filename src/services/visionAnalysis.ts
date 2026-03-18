import { randomUUID } from 'crypto';
import fs from 'fs/promises';
import { openaiCircuitBreaker } from '../utils/circuitBreaker.js';

export interface VisionAnalysisResult {
  style_classification: { genre: string; style: string; period?: string; confidence: number };
  subject_matter: { subjects: string[]; primary_subject: string; confidence: number };
  composition: { rule_of_thirds: boolean; balance: string; focal_points: number; depth: string };
  medium_detection: { medium: string; materials: string[]; surface?: string; confidence: number };
  palette: {
    dominant_colors: Array<{ color: string; percentage: number }>;
    color_harmony: string;
    temperature: string;
  };
  orientation: { orientation: string; aspect_ratio: string };
  quality_signals: { sharpness: number; glare_detected: boolean; glare_severity?: string; dynamic_range: number };
}

export class VisionAnalysisService {
  constructor(
    private db: any,
    private apiKey: string,
    private logger?: any,
    private modelName: string = 'gpt-4-vision-preview',
  ) {
    this.logger = logger || console;
  }

  async analyzeImage(masterId: string, imageFileId: string, imagePath: string): Promise<string> {
    const startTime = Date.now();
    const imageBuffer = await fs.readFile(imagePath);
    const base64Image = imageBuffer.toString('base64');
    const mimeType = this.getMimeType(imagePath);
    const analysisResult = await this.callVisionAPI(base64Image, mimeType);
    const processingTime = Date.now() - startTime;
    const analysisId = randomUUID();
    this.db
      .prepare(
        `INSERT INTO vision_analysis (analysis_id, master_id, image_file_id, model_provider, model_name, model_version, style_classification, subject_matter, composition, medium_detection, palette, orientation, quality_signals, analyzed_at, processing_time_ms, cost_usd) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), ?, ?)`,
      )
      .run(
        analysisId,
        masterId,
        imageFileId,
        'openai',
        this.modelName,
        null,
        JSON.stringify(analysisResult.style_classification),
        JSON.stringify(analysisResult.subject_matter),
        JSON.stringify(analysisResult.composition),
        JSON.stringify(analysisResult.medium_detection),
        JSON.stringify(analysisResult.palette),
        JSON.stringify(analysisResult.orientation),
        JSON.stringify(analysisResult.quality_signals),
        processingTime,
        this.estimateCost(),
      );
    return analysisId;
  }

  private async callVisionAPI(base64Image: string, mimeType: string): Promise<VisionAnalysisResult> {
    const cb = openaiCircuitBreaker(this.logger);
    const response = await cb.exec(() =>
      fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify({
          model: this.modelName,
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: 'Analyze this artwork and provide JSON with: style_classification{genre,style,period,confidence}, subject_matter{subjects[],primary_subject,confidence}, composition{rule_of_thirds,balance,focal_points,depth}, medium_detection{medium,materials[],surface,confidence}, palette{dominant_colors[{color,percentage}],color_harmony,temperature}, orientation{orientation,aspect_ratio}, quality_signals{sharpness,glare_detected,glare_severity,dynamic_range}',
                },
                { type: 'image_url', image_url: { url: `data:${mimeType};base64,${base64Image}`, detail: 'high' } },
              ],
            },
          ],
          max_tokens: 1500,
          temperature: 0.1,
        }),
      }),
    );
    if (!response.ok) throw new Error(`OpenAI API error: ${response.status}`);
    const data: any = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || content.trim().length === 0) {
      throw new Error('OpenAI API returned an unexpected response shape');
    }
    return JSON.parse(content);
  }

  getAnalysis(masterId: string): any {
    const analysis: any = this.db
      .prepare(`SELECT * FROM vision_analysis WHERE master_id = ? ORDER BY analyzed_at DESC LIMIT 1`)
      .get(masterId);
    if (!analysis) return null;
    return {
      ...analysis,
      style_classification: JSON.parse(analysis.style_classification),
      subject_matter: JSON.parse(analysis.subject_matter),
      composition: JSON.parse(analysis.composition),
      medium_detection: JSON.parse(analysis.medium_detection),
      palette: JSON.parse(analysis.palette),
      orientation: JSON.parse(analysis.orientation),
      quality_signals: JSON.parse(analysis.quality_signals),
    };
  }

  visionToMetadata(analysisId: string): Record<string, any> {
    const analysis: any = this.db.prepare(`SELECT * FROM vision_analysis WHERE analysis_id = ?`).get(analysisId);
    if (!analysis) throw new Error(`Analysis ${analysisId} not found`);
    const styleClass = JSON.parse(analysis.style_classification);
    const subjectMatter = JSON.parse(analysis.subject_matter);
    const mediumDetection = JSON.parse(analysis.medium_detection);
    const palette = JSON.parse(analysis.palette);
    const orientation = JSON.parse(analysis.orientation);
    return {
      style: styleClass.style,
      genre: styleClass.genre,
      period: styleClass.period,
      subject_matter: subjectMatter.subjects,
      primary_subject: subjectMatter.primary_subject,
      medium: mediumDetection.medium,
      materials: mediumDetection.materials,
      surface: mediumDetection.surface,
      dominant_colors: palette.dominant_colors.map((c: any) => c.color),
      color_temperature: palette.temperature,
      orientation: orientation.orientation,
      aspect_ratio: orientation.aspect_ratio,
    };
  }

  getConfidenceScores(analysisId: string): Record<string, number> {
    const analysis: any = this.db.prepare(`SELECT * FROM vision_analysis WHERE analysis_id = ?`).get(analysisId);
    if (!analysis) throw new Error(`Analysis ${analysisId} not found`);
    const styleClass = JSON.parse(analysis.style_classification);
    const subjectMatter = JSON.parse(analysis.subject_matter);
    const mediumDetection = JSON.parse(analysis.medium_detection);
    const qualitySignals = JSON.parse(analysis.quality_signals);
    return {
      style: styleClass.confidence,
      genre: styleClass.confidence,
      subject_matter: subjectMatter.confidence,
      medium: mediumDetection.confidence,
      sharpness: qualitySignals.sharpness,
    };
  }

  private getMimeType(filePath: string): string {
    const ext = filePath.split('.').pop()?.toLowerCase();
    switch (ext) {
      case 'jpg':
      case 'jpeg':
        return 'image/jpeg';
      case 'png':
        return 'image/png';
      case 'tiff':
      case 'tif':
        return 'image/tiff';
      default:
        return 'image/jpeg';
    }
  }

  private estimateCost(): number {
    return 0.02;
  }

  getAnalysisStats(): {
    total_analyses: number;
    total_cost_usd: number;
    avg_processing_time_ms: number;
    by_model: Record<string, number>;
  } {
    const stats: any = this.db
      .prepare(
        `SELECT COUNT(*) as total, SUM(cost_usd) as total_cost, AVG(processing_time_ms) as avg_time, model_name, COUNT(*) as model_count FROM vision_analysis GROUP BY model_name`,
      )
      .all();
    const byModel: Record<string, number> = {};
    let total = 0,
      totalCost = 0,
      avgTime = 0;
    for (const row of stats) {
      byModel[row.model_name] = row.model_count;
      total += row.total;
      totalCost += row.total_cost || 0;
      avgTime = row.avg_time || 0;
    }
    return {
      total_analyses: total,
      total_cost_usd: Math.round(totalCost * 100) / 100,
      avg_processing_time_ms: Math.round(avgTime),
      by_model: byModel,
    };
  }
}

export default VisionAnalysisService;
