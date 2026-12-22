/**
 * Vigía de errores de CONECTA (Lambda). EventBridge la llama cada 5 minutos y a las 7 a. m. de
 * Honduras con { tipo: "resumen" }. La lógica está en logic.mjs; aquí solo se conecta con AWS.
 * El SDK de AWS ya viene en el runtime de Node de Lambda: no hay nada que instalar.
 */
import { CloudWatchClient, GetMetricDataCommand } from "@aws-sdk/client-cloudwatch";
import {
  CloudWatchLogsClient,
  GetQueryResultsCommand,
  StartQueryCommand,
} from "@aws-sdk/client-cloudwatch-logs";
import { PublishCommand, SNSClient } from "@aws-sdk/client-sns";
import { run } from "./logic.mjs";

const { STAGE = "dev", TOPIC_ARN, LOG_GROUPS = "", METRIC_NAMESPACE } = process.env;
const logGroupNames = LOG_GROUPS.split(",").filter(Boolean);

const logs = new CloudWatchLogsClient({});
const cloudwatch = new CloudWatchClient({});
const sns = new SNSClient({});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Cuántos errores hubo (la métrica que cuentan los filtros de los grupos de logs). */
async function countErrors(start, end) {
  const result = await cloudwatch.send(
    new GetMetricDataCommand({
      StartTime: new Date(start),
      EndTime: new Date(end),
      MetricDataQueries: [
        {
          Id: "errores",
          MetricStat: {
            Metric: { Namespace: METRIC_NAMESPACE, MetricName: "Errores" },
            Period: 300,
            Stat: "Sum",
          },
        },
      ],
    }),
  );
  return (result.MetricDataResults?.[0]?.Values ?? []).reduce((sum, value) => sum + value, 0);
}

/** Corre una consulta de Logs Insights y espera el resultado (normalmente tarda unos segundos). */
async function query(queryString, start, end) {
  const { queryId } = await logs.send(
    new StartQueryCommand({
      logGroupNames,
      queryString,
      startTime: Math.floor(start / 1000),
      // El final no se incluye: un error justo en el borde cuenta en la ventana siguiente.
      endTime: Math.floor((end - 1) / 1000),
    }),
  );
  for (let attempt = 0; attempt < 60; attempt++) {
    await sleep(1000);
    const result = await logs.send(new GetQueryResultsCommand({ queryId }));
    if (result.status === "Complete") {
      return (result.results ?? []).map((row) =>
        Object.fromEntries(
          row
            .filter((cell) => cell.field && cell.field !== "@ptr")
            .map((cell) => [cell.field, cell.value ?? ""]),
        ),
      );
    }
    if (["Failed", "Cancelled", "Timeout", "Unknown"].includes(result.status ?? "")) {
      throw new Error(`La consulta de Logs Insights terminó con estado ${result.status}`);
    }
  }
  throw new Error("La consulta de Logs Insights tardó más de un minuto");
}

async function publish(subject, message) {
  await sns.send(new PublishCommand({ TopicArn: TOPIC_ARN, Subject: subject, Message: message }));
}

export async function handler(event) {
  const result = await run(event ?? {}, { stage: STAGE, countErrors, query, publish });
  console.log(JSON.stringify({ msg: "Vigía de errores", tipo: event?.tipo ?? "vigia", ...result }));
  return result;
}
