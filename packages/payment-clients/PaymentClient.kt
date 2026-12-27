package app.noshashi

import java.net.URL
import javax.net.ssl.HttpsURLConnection
import kotlinx.serialization.*
import kotlinx.serialization.json.Json

@Serializable data class Payment(val chain:String,val asset:String,val recipient:String,val amount:String,
    val sender:String?=null,val region:String?=null,val locale:String?=null)
@Serializable enum class Verdict { GO, HOLD, @SerialName("NO-GO") NO_GO }
@Serializable data class Reason(val code:String,val severity:String,val title:String,val localized_message:String)
@Serializable data class Ledger(val chain:String,val ledger_index_or_block:String?,val timestamp_utc:String?,val finality_status:String)
@Serializable data class Evidence(val schema_version:String,val canonical_payload_hash_sha256:String)
@Serializable data class Verification(val verdict:Verdict,val risk_score:Int,val reasons:List<Reason>,
    val ledger_context:Ledger,val evidence:Evidence)

// Blocking IO. Use a trusted backend URL and a short-lived user token on mobile devices.
fun verifyPayment(payment:Payment,endpoint:URL,token:String):Verification {
    require(endpoint.protocol=="https" && endpoint.userInfo==null && token.isNotBlank())
    val c=endpoint.openConnection() as HttpsURLConnection
    try {
        c.instanceFollowRedirects=false
        c.connectTimeout=10000
        c.readTimeout=30000
        c.requestMethod="POST"
        c.doOutput=true
        c.setRequestProperty("Content-Type","application/json")
        c.setRequestProperty("Authorization","Bearer $token")
        c.outputStream.use { it.write(Json.encodeToString(payment).encodeToByteArray()) }
        check(c.responseCode==200) { "Verification HTTP ${c.responseCode}" }
        val v=Json.decodeFromString<Verification>(c.inputStream.bufferedReader().use{it.readText()})
        check(v.ledger_context.chain==payment.chain && v.risk_score in 0..100 &&
            v.evidence.schema_version=="1.0.0" && Regex("[A-F0-9]{64}").matches(v.evidence.canonical_payload_hash_sha256))
        if(v.verdict==Verdict.GO) check(v.risk_score<50 && v.reasons.all{it.severity=="info"} &&
            !v.ledger_context.timestamp_utc.isNullOrBlank() && !v.ledger_context.ledger_index_or_block.isNullOrBlank() &&
            v.ledger_context.finality_status in listOf("finalized","validated"))
        return v
    } finally { c.disconnect() }
}
