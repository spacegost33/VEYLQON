package ai.airreborn

object LocalMath {
    fun solve(input:String):String?{
        var s=input.lowercase().trim().replace(Regex("^(?:calculate|compute|what is|what's|solve)\\s+"),"").replace("times","*").replace("plus","+").replace("minus","-").replace("divided by","/").replace("×","*").replace("÷","/").replace("−","-").removeSuffix("?")
        val percent=Regex("([0-9]+(?:\\.[0-9]+)?) percent of ([0-9]+(?:\\.[0-9]+)?)").matchEntire(s)
        if(percent!=null)return format(percent.groupValues[1].toDouble()*percent.groupValues[2].toDouble()/100)
        s=s.replace(Regex("\\s"),"")
        if(s.length !in 1..160||!s.matches(Regex("[0-9.()+*/%^-]+"))||!s.any{it in "+-*/%^"})return null
        return try{val p=Parser(s);val n=p.expression();require(p.i==s.length);format(n)}catch(e:Exception){"Invalid or out-of-range calculation."}
    }
    private fun format(x:Double):String{require(x.isFinite()&&kotlin.math.abs(x)<=1e15);return java.math.BigDecimal.valueOf(x).stripTrailingZeros().toPlainString()}
    private class Parser(val s:String){
        var i=0;var depth=0
        fun expression():Double{require(++depth<=20);var v=term();while(i<s.length&&s[i] in "+-"){val op=s[i++];val r=term();v=if(op=='+')v+r else v-r};depth--;return v}
        fun term():Double{var v=unary();while(i<s.length&&s[i] in "*/%"){val op=s[i++];val r=unary();v=when(op){'*'->v*r;'/'->v/r;else->v%r}};return v}
        fun unary():Double{if(i<s.length&&s[i] in "+-"){val neg=s[i++]=='-';val r=unary();return if(neg)-r else r};return power()}
        fun power():Double{val v=primary();if(i<s.length&&s[i]=='^'){i++;val r=unary();require(kotlin.math.abs(r)<=100);return Math.pow(v,r)};return v}
        fun primary():Double{if(i<s.length&&s[i]=='('){i++;val v=expression();require(i<s.length&&s[i++]==')');return v};val a=i;while(i<s.length&&(s[i].isDigit()||s[i]=='.'))i++;require(i>a);return s.substring(a,i).toDouble()}
    }
}
